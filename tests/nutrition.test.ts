import { describe, expect, it } from "vitest";
import {
  emptyNutrientPanel,
  type NutritionLabelExtraction,
} from "@/lib/contracts/schemas";
import {
  FIBER_BONUS,
  PROTEIN_BONUS,
  SATFAT_TIERS,
  SODIUM_TIERS,
  SUGAR_TIERS,
  buildNutritionAnalysis,
  computeNutrition,
  computeRedFlags,
  fillDerivedNutrients,
  parseServingsPerContainer,
  parseServingSize,
  pickBonusTier,
  pickPenaltyTier,
} from "@/lib/engine/nutrition";
import { evaluateScore } from "@/lib/engine/scoring";
import { panel, scoreInput } from "./helpers";

function extraction(overrides: Partial<NutritionLabelExtraction> = {}): NutritionLabelExtraction {
  return {
    serving_size_raw: null,
    servings_per_container_raw: null,
    basis_unit: "g",
    panel_basis: "per_serving",
    panel_values: emptyNutrientPanel(),
    other_nutrients: [],
    panel_complete: true,
    confidence: "high",
    ...overrides,
  };
}

describe("parseo de porciones", () => {
  it.each([
    ["30 g", 30],
    ["30g", 30],
    ["1 cup (240 ml)", 240],
    ["2 rebanadas (56 g)", 56],
    ["1/2 taza (120 ml)", 120],
    ["1,5 L", 1500],
    ["0.5 kg", 500],
    ["2 cucharadas (30 g) + 1 vaso (250 ml)", 250],
  ])("parseServingSize(%s) = %s", (raw, expected) => {
    expect(parseServingSize(raw)).toBe(expected);
  });

  it("devuelve null si no hay medida métrica", () => {
    expect(parseServingSize("1 porción")).toBeNull();
    expect(parseServingSize("2 slices")).toBeNull();
    expect(parseServingSize(null)).toBeNull();
    expect(parseServingSize(undefined)).toBeNull();
  });

  it.each([
    ["about 1.7", 1.7],
    ["8.5 porciones", 8.5],
    ["1,5", 1.5],
    ["Aprox. 12", 12],
  ])("parseServingsPerContainer(%s) = %s", (raw, expected) => {
    expect(parseServingsPerContainer(raw)).toBe(expected);
  });

  it("rechaza porciones por envase nulas o no positivas", () => {
    expect(parseServingsPerContainer("0")).toBeNull();
    expect(parseServingsPerContainer("n/a")).toBeNull();
    expect(parseServingsPerContainer(null)).toBeNull();
  });
});

describe("identidades derivadas deterministas", () => {
  it("convierte kJ <-> kcal y sal <-> sodio sin sobrescribir valores explícitos", () => {
    const fromKj = fillDerivedNutrients(panel({ energy_kj: 418.4 }));
    expect(fromKj.energy_kcal).toBeCloseTo(100, 6);
    expect(fromKj.salt_g).toBeNull();

    const fromKcal = fillDerivedNutrients(panel({ energy_kcal: 100 }));
    expect(fromKcal.energy_kj).toBeCloseTo(418.4, 6);

    // sal (g) × 400 = sodio (mg)
    const fromSalt = fillDerivedNutrients(panel({ salt_g: 2 }));
    expect(fromSalt.sodium_mg).toBe(800);
    expect(fromSalt.salt_g).toBe(2);

    // sodio (mg) / 400 = sal (g)
    const fromSodium = fillDerivedNutrients(panel({ sodium_mg: 400 }));
    expect(fromSodium.salt_g).toBe(1);

    const explicit = fillDerivedNutrients(panel({ energy_kcal: 200, energy_kj: 999, sodium_mg: 100, salt_g: 5 }));
    expect(explicit.energy_kj).toBe(999);
    expect(explicit.sodium_mg).toBe(100);
    expect(explicit.salt_g).toBe(5);
  });

  it("no inventa valores cuando ambos campos son null", () => {
    const empty = fillDerivedNutrients(emptyNutrientPanel());
    expect(Object.values(empty).every((v) => v === null)).toBe(true);
  });
});

describe("computeNutrition: escalado y base", () => {
  const granolaLabel = extraction({
    serving_size_raw: "40 g (1/2 taza)",
    servings_per_container_raw: "8.5",
    basis_unit: "g",
    panel_basis: "per_serving",
    panel_complete: true,
    panel_values: panel({
      energy_kcal: 190,
      energy_kj: 795,
      total_fat_g: 9,
      saturated_fat_g: 1.5,
      trans_fat_g: 0,
      cholesterol_mg: 0,
      sodium_mg: 60,
      total_carbohydrate_g: 23,
      dietary_fiber_g: 4,
      total_sugars_g: 6,
      added_sugars_g: 5,
      protein_g: 5,
    }),
  });

  it("panel por porción: normaliza a 100 g y a envase completo", () => {
    const comp = computeNutrition(granolaLabel);
    expect(comp.n).toBe(1);
    expect(comp.hasPer100).toBe(true);
    expect(comp.servingGrams).toBe(40);
    expect(comp.servings_per_container).toBe(8.5);
    expect(comp.basis_unit).toBe("g");

    expect(comp.per_serving.energy_kcal).toBe(190);
    expect(comp.per_serving.salt_g).toBeCloseTo(0.15, 6);

    expect(comp.per_100_units.energy_kcal).toBe(475);
    expect(comp.per_100_units.added_sugars_g).toBe(12.5);
    expect(comp.per_100_units.sodium_mg).toBe(150);
    expect(comp.per_100_units.salt_g).toBeCloseTo(0.375, 6);
    expect(comp.per_100_units.saturated_fat_g).toBeCloseTo(3.75, 6);
    expect(comp.per_100_units.dietary_fiber_g).toBe(10);
    expect(comp.per_100_units.protein_g).toBe(12.5);
    // Los campos ausentes siguen siendo null (null ≠ 0).
    expect(comp.per_100_units.vitamin_d_mcg).toBeNull();
    expect(comp.per_100_units.potassium_mg).toBeNull();

    expect(comp.per_container.energy_kcal).toBeCloseTo(1615, 6);
    expect(comp.per_container.added_sugars_g).toBeCloseTo(42.5, 6);
    expect(comp.per_container.sodium_mg).toBeCloseTo(510, 6);
  });

  it("panel por 100: no reescala los valores por 100 y deriva porción y envase", () => {
    const comp = computeNutrition(
      extraction({
        serving_size_raw: "250 ml",
        servings_per_container_raw: "2",
        basis_unit: "ml",
        panel_basis: "per_100",
        panel_complete: true,
        panel_values: panel({
          energy_kcal: 42,
          total_sugars_g: 10.5,
          added_sugars_g: 10.5,
          saturated_fat_g: 0,
          sodium_mg: 10,
          dietary_fiber_g: 0,
          protein_g: 0,
          trans_fat_g: 0,
        }),
      }),
    );
    expect(comp.n).toBe(1);
    expect(comp.hasPer100).toBe(true);
    expect(comp.basis_unit).toBe("ml");
    expect(comp.per_100_units.energy_kcal).toBe(42);
    expect(comp.per_100_units.added_sugars_g).toBe(10.5);
    expect(comp.per_100_units.salt_g).toBeCloseTo(0.025, 6);

    expect(comp.per_serving.energy_kcal).toBeCloseTo(105, 6);
    expect(comp.per_serving.added_sugars_g).toBeCloseTo(26.25, 6);
    expect(comp.per_serving.sodium_mg).toBeCloseTo(25, 6);
    expect(comp.per_serving.salt_g).toBeCloseTo(0.0625, 6);

    expect(comp.per_container.energy_kcal).toBeCloseTo(210, 6);
    expect(comp.per_container.added_sugars_g).toBeCloseTo(52.5, 6);
  });

  it("panel por 100 sin tamaño de porción: no inventa per_serving ni per_container", () => {
    const comp = computeNutrition(
      extraction({
        serving_size_raw: null,
        servings_per_container_raw: "4",
        panel_basis: "per_100",
        panel_complete: true,
        panel_values: panel({
          energy_kcal: 400,
          total_sugars_g: 5,
          saturated_fat_g: 1,
          sodium_mg: 100,
          dietary_fiber_g: 8,
          protein_g: 12,
        }),
      }),
    );
    expect(comp.n).toBe(1);
    expect(comp.hasPer100).toBe(true);
    expect(comp.per_100_units.energy_kcal).toBe(400);
    expect(Object.values(comp.per_serving).every((v) => v === null)).toBe(true);
    expect(Object.values(comp.per_container).every((v) => v === null)).toBe(true);
  });

  it("base desconocida o panel incompleto reducen N de forma determinista", () => {
    const unknownBasis = computeNutrition({ ...granolaLabel, basis_unit: "unknown" });
    expect(unknownBasis.n).toBe(0);
    expect(unknownBasis.hasPer100).toBe(false);

    const unknownPanel = computeNutrition({ ...granolaLabel, panel_basis: "unknown" });
    expect(unknownPanel.n).toBe(0);
    expect(unknownPanel.hasPer100).toBe(false);

    // Panel marcado como incompleto con energía y 4 grupos núcleo -> N = 0.5.
    const incomplete = computeNutrition({ ...granolaLabel, panel_complete: false });
    expect(incomplete.n).toBe(0.5);
    expect(incomplete.hasPer100).toBe(true);

    // Solo 2 grupos núcleo + energía -> N = 0.5.
    const few = computeNutrition(
      extraction({
        serving_size_raw: "30 g",
        panel_basis: "per_serving",
        panel_complete: true,
        panel_values: panel({ energy_kcal: 120, added_sugars_g: 8, protein_g: 2 }),
      }),
    );
    expect(few.n).toBe(0.5);

    // Sin energía aunque haya varios grupos -> N = 0.
    const noEnergy = computeNutrition(
      extraction({
        serving_size_raw: "30 g",
        panel_basis: "per_serving",
        panel_complete: true,
        panel_values: panel({ added_sugars_g: 8, sodium_mg: 100, saturated_fat_g: 1, dietary_fiber_g: 2, protein_g: 3 }),
      }),
    );
    expect(noEnergy.n).toBe(0);
    expect(noEnergy.hasPer100).toBe(false);

    // Solo 1 grupo núcleo + energía -> insuficiente.
    const oneGroup = computeNutrition(
      extraction({
        serving_size_raw: "30 g",
        panel_basis: "per_serving",
        panel_values: panel({ energy_kcal: 120, added_sugars_g: 8 }),
      }),
    );
    expect(oneGroup.n).toBe(0);
  });

  it("el sodio derivado de la sal alimenta el motor de score", () => {
    const comp = computeNutrition(
      extraction({
        serving_size_raw: "100 g",
        basis_unit: "g",
        panel_basis: "per_100",
        panel_complete: true,
        panel_values: panel({
          energy_kcal: 200,
          total_sugars_g: 2,
          salt_g: 2.6, // -> 1040 mg de sodio
          saturated_fat_g: 1,
          dietary_fiber_g: 1,
          protein_g: 1,
        }),
      }),
    );
    expect(comp.n).toBe(1);
    expect(comp.per_100_units.sodium_mg).toBeCloseTo(1040, 6);
    expect(comp.per_100_units.salt_g).toBe(2.6);

    const ev = evaluateScore(
      scoreInput({
        per100: comp.per_100_units,
        basisUnit: comp.basis_unit,
        ingredients: [],
      }),
    );
    expect(ev.applied).toHaveLength(1);
    expect(ev.applied[0].ruleId).toMatch(/^NUT_SODIUM_T3@/);
    expect(ev.applied[0].points).toBe(-8);
    expect(ev.score).toBe(92);
  });
});

describe("umbrales y red flags", () => {
  it("pickPenaltyTier usa comparación estricta > y pickBonusTier usa >=", () => {
    expect(pickPenaltyTier(null, SODIUM_TIERS)).toBeNull();
    expect(pickPenaltyTier(300, SODIUM_TIERS)).toBeNull();
    expect(pickPenaltyTier(300.1, SODIUM_TIERS)).toEqual({ index: 0, points: -2, above: 300 });
    expect(pickPenaltyTier(1001, SODIUM_TIERS)).toEqual({ index: 2, points: -8, above: 1000 });

    expect(pickBonusTier(null, FIBER_BONUS)).toBeNull();
    expect(pickBonusTier(2.9, FIBER_BONUS)).toBeNull();
    expect(pickBonusTier(3, FIBER_BONUS)).toEqual({ index: 0, points: 2, above: 3 });
    expect(pickBonusTier(6, FIBER_BONUS)).toEqual({ index: 1, points: 4, above: 6 });
    expect(pickBonusTier(10, PROTEIN_BONUS)).toEqual({ index: 1, points: 2, above: 10 });
    expect(SUGAR_TIERS.liquid[0].above).toBe(2.5);
    expect(SATFAT_TIERS).toHaveLength(3);
  });

  it("genera red flags localizados ES/EN con severidad ámbar/roja", () => {
    const per100 = panel({
      total_sugars_g: 25,
      sodium_mg: 700,
      saturated_fat_g: 4,
      trans_fat_g: 0.5,
    });
    const es = computeRedFlags(per100, "g", "es");
    const en = computeRedFlags(per100, "g", "en");
    expect(es.map((f) => f.rule_id)).toEqual(["NUT_SUGAR", "NUT_SODIUM", "NUT_SATFAT", "NUT_TRANS"]);
    expect(en.map((f) => f.rule_id)).toEqual(es.map((f) => f.rule_id));
    expect(es.map((f) => f.severity)).toEqual(["red", "red", "amber", "red"]);

    expect(es[0].label).toBe("Azúcares totales muy alto");
    expect(es[0].detail).toBe("25.0 g por 100 g (umbral 20 g).");
    expect(en[0].label).toBe("Total sugars very high");
    expect(en[0].detail).toBe("25.0 g per 100 g (threshold 20 g).");

    expect(es[1].label).toBe("Sodio alto");
    expect(es[1].detail).toBe("700 mg por 100 g (umbral 600 mg).");
    expect(en[1].label).toBe("Sodium high");
    expect(es[2].label).toBe("Grasa saturada moderado");
    expect(es[2].detail).toBe("4.0 g por 100 g (umbral 3 g).");
    expect(en[2].label).toBe("Saturated fat moderate");
    expect(en[3].label).toBe("Trans fat");
    expect(es[3].detail).toContain("0.5 g de grasas trans por 100 g");
    expect(en[3].detail).toContain("0.5 g trans fat per 100 g");
  });

  it("usa umbrales líquidos para azúcares (100 ml) y muestra el detalle correcto", () => {
    const flags = computeRedFlags(panel({ added_sugars_g: 6 }), "ml", "en");
    expect(flags).toHaveLength(1);
    expect(flags[0].rule_id).toBe("NUT_SUGAR");
    expect(flags[0].severity).toBe("red"); // tramo 2
    expect(flags[0].label).toBe("Added sugars high");
    expect(flags[0].detail).toBe("6.0 g per 100 ml (threshold 5 g).");

    const low = computeRedFlags(panel({ added_sugars_g: 3 }), "ml", "es");
    expect(low[0].severity).toBe("amber");
    expect(low[0].label).toBe("Azúcares añadidos moderado");
    expect(low[0].detail).toBe("3.0 g por 100 ml (umbral 2.5 g).");
  });

  it("no genera red flags en los límites exactos ni con trans = 0", () => {
    const flags = computeRedFlags(panel({ added_sugars_g: 5, sodium_mg: 300, saturated_fat_g: 3, trans_fat_g: 0 }), "g", "es");
    expect(flags).toEqual([]);
  });

  it("buildNutritionAnalysis localiza red flags y vacía la lista si no hay base por 100", () => {
    const extractionSoda = extraction({
      serving_size_raw: "355 ml (1 lata)",
      servings_per_container_raw: "about 1.7",
      basis_unit: "ml",
      panel_basis: "per_100",
      panel_complete: true,
      panel_values: panel({
        energy_kcal: 43,
        saturated_fat_g: 0,
        trans_fat_g: 0,
        sodium_mg: 12,
        total_sugars_g: 10.8,
        added_sugars_g: 10.8,
        dietary_fiber_g: 0,
        protein_g: 0,
      }),
    });
    const comp = computeNutrition(extractionSoda);
    const es = buildNutritionAnalysis(comp, "es");
    const en = buildNutritionAnalysis(comp, "en");
    expect(es.serving_size).toBe("355 ml (1 lata)");
    expect(es.servings_per_container).toBe(1.7);
    expect(es.basis_unit).toBe("ml");
    expect(es.per_100_units.energy_kcal).toBe(43);
    expect(es.per_serving.energy_kcal).toBeCloseTo(152.65, 6);
    expect(es.red_flags).toHaveLength(1);
    expect(es.red_flags[0].label).toBe("Azúcares añadidos muy alto");
    expect(en.red_flags[0].label).toBe("Added sugars very high");
    expect(en.red_flags[0].detail).toBe("10.8 g per 100 ml (threshold 10 g).");

    const unknown = computeNutrition({ ...extractionSoda, basis_unit: "unknown" });
    expect(buildNutritionAnalysis(unknown, "es").red_flags).toEqual([]);
  });
});
