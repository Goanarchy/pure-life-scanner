import { describe, expect, it } from "vitest";
import type { NutrientKey } from "@/lib/contracts/schemas";
import {
  RULES_VERSION,
  completenessScore,
  evaluateScore,
  gradeFromScore,
  renderVerdict,
  scoreOnly,
} from "@/lib/engine/scoring";
import { CLEAN_RADAR, FULL_COMPLETENESS, ingredient, panel, panelFor, scoreInput } from "./helpers";

const ruleIds = (ev: { applied: { ruleId: string }[] }) => ev.applied.map((r) => r.ruleId);
const at = (base: string) => `${base}@${RULES_VERSION}`;

describe("tramos y completitud", () => {
  it.each([
    [100, "Excelente"],
    [85, "Excelente"],
    [84, "Bueno"],
    [70, "Bueno"],
    [69, "Regular"],
    [50, "Regular"],
    [49, "Malo"],
    [30, "Malo"],
    [29, "Evitar"],
    [0, "Evitar"],
  ] as const)("gradeFromScore(%i) = %s", (score, grade) => {
    expect(gradeFromScore(score)).toBe(grade);
  });

  it("calcula la completitud con los pesos 0.35/0.30/0.15/0.10/0.10", () => {
    expect(completenessScore(FULL_COMPLETENESS)).toBe(1);
    expect(completenessScore({ nutrition: 0.5, ingredients: 0.5, identity: 0.5, label: 0, radar: 0 })).toBeCloseTo(0.4, 6);
    expect(completenessScore({ nutrition: 1, ingredients: 1, identity: 0, label: 1, radar: 0.5 })).toBeCloseTo(0.8, 6);
    expect(completenessScore({ nutrition: 0, ingredients: 0, identity: 0, label: 0, radar: 0 })).toBe(0);
  });

  it("sin disparadores devuelve 100 Excelente y no provisional", () => {
    const ev = evaluateScore(scoreInput());
    expect(ev.score).toBe(100);
    expect(ev.grade).toBe("Excelente");
    expect(ev.insufficient).toBe(false);
    expect(ev.isProvisional).toBe(false);
    expect(ev.applied).toEqual([]);
    expect(scoreOnly(scoreInput())).toBe(100);
  });
});

describe("nutrición: umbrales estrictos y bonus inclusivos", () => {
  const cases: [NutrientKey, number, string | null, number][] = [
    // azúcares sólidos
    ["added_sugars_g", 5, null, 0],
    ["added_sugars_g", 5.001, "NUT_SUGAR_T1", -3],
    ["added_sugars_g", 10, "NUT_SUGAR_T1", -3],
    ["added_sugars_g", 10.001, "NUT_SUGAR_T2", -6],
    ["added_sugars_g", 20, "NUT_SUGAR_T2", -6],
    ["added_sugars_g", 20.001, "NUT_SUGAR_T3", -10],
    // sodio
    ["sodium_mg", 300, null, 0],
    ["sodium_mg", 300.001, "NUT_SODIUM_T1", -2],
    ["sodium_mg", 600, "NUT_SODIUM_T1", -2],
    ["sodium_mg", 600.001, "NUT_SODIUM_T2", -5],
    ["sodium_mg", 1000, "NUT_SODIUM_T2", -5],
    ["sodium_mg", 1000.001, "NUT_SODIUM_T3", -8],
    // grasa saturada
    ["saturated_fat_g", 3, null, 0],
    ["saturated_fat_g", 3.001, "NUT_SATFAT_T1", -2],
    ["saturated_fat_g", 6, "NUT_SATFAT_T1", -2],
    ["saturated_fat_g", 6.001, "NUT_SATFAT_T2", -5],
    ["saturated_fat_g", 10, "NUT_SATFAT_T2", -5],
    ["saturated_fat_g", 10.001, "NUT_SATFAT_T3", -8],
  ];

  it.each(cases)("%s = %d -> %s (%d pts)", (key, value, expectedRule, expectedPoints) => {
    const ev = evaluateScore(scoreInput({ per100: panelFor(key, value) }));
    if (expectedRule === null) {
      expect(ev.applied).toEqual([]);
      expect(ev.score).toBe(100);
    } else {
      expect(ev.applied).toHaveLength(1);
      expect(ev.applied[0].ruleId).toBe(at(expectedRule));
      expect(ev.applied[0].points).toBe(expectedPoints);
      expect(ev.score).toBe(100 + expectedPoints);
    }
  });

  it("los líquidos usan umbrales de azúcar más estrictos (2.5 / 5 / 10 g por 100 ml)", () => {
    const solidAt6 = evaluateScore(scoreInput({ basisUnit: "g", per100: panel({ added_sugars_g: 6 }) }));
    const liquidAt6 = evaluateScore(scoreInput({ basisUnit: "ml", per100: panel({ added_sugars_g: 6 }) }));
    expect(ruleIds(solidAt6)).toEqual([at("NUT_SUGAR_T1")]);
    expect(ruleIds(liquidAt6)).toEqual([at("NUT_SUGAR_T2")]);
    expect(ruleIds(evaluateScore(scoreInput({ basisUnit: "ml", per100: panel({ added_sugars_g: 2.5 }) })))).toEqual([]);
    expect(ruleIds(evaluateScore(scoreInput({ basisUnit: "ml", per100: panel({ added_sugars_g: 2.6 }) })))).toEqual([at("NUT_SUGAR_T1")]);
    expect(ruleIds(evaluateScore(scoreInput({ basisUnit: "ml", per100: panel({ added_sugars_g: 10.1 }) })))).toEqual([at("NUT_SUGAR_T3")]);
  });

  it("si no hay azúcares añadidos usa azúcares totales y lo indica en la evidencia", () => {
    const ev = evaluateScore(scoreInput({ per100: panel({ total_sugars_g: 21 }) }));
    expect(ev.applied[0].ruleId).toBe(at("NUT_SUGAR_T3"));
    expect(ev.applied[0].label.es).toBe("Azúcares totales");
    expect(ev.applied[0].evidence.es).toContain("azúcares totales");
    expect(ev.applied[0].evidence.en).toContain("total sugars");
    expect(ev.score).toBe(90);

    const withAdded = evaluateScore(scoreInput({ per100: panel({ total_sugars_g: 30, added_sugars_g: 6 }) }));
    expect(withAdded.applied[0].ruleId).toBe(at("NUT_SUGAR_T1"));
    expect(withAdded.applied[0].label.es).toBe("Azúcares añadidos");
    expect(withAdded.score).toBe(97);
  });

  it("grasas trans > 0 penaliza -15 y dispara el tope duro de 45", () => {
    const ev = evaluateScore(scoreInput({ per100: panel({ trans_fat_g: 0.2 }) }));
    expect(ruleIds(ev)).toEqual([at("NUT_TRANS"), at("CAP_TRANS")]);
    expect(ev.applied[0].points).toBe(-15);
    // 100 - 15 = 85, el tope lo baja a 45 (-40)
    expect(ev.applied[1].points).toBe(-40);
    expect(ev.score).toBe(45);
    expect(ev.hasTransTrigger).toBe(true);
  });

  it("grasas trans = 0 no dispara nada", () => {
    const ev = evaluateScore(scoreInput({ per100: panel({ trans_fat_g: 0 }) }));
    expect(ev.applied).toEqual([]);
    expect(ev.hasTransTrigger).toBe(false);
    expect(ev.score).toBe(100);
  });

  it("combina penalizaciones de nutrición (21 g azúcares, 1200 mg sodio, 11 g saturada)", () => {
    const ev = evaluateScore(
      scoreInput({ per100: panel({ added_sugars_g: 21, sodium_mg: 1200, saturated_fat_g: 11, trans_fat_g: 0 }) }),
    );
    expect(ruleIds(ev)).toEqual([at("NUT_SUGAR_T3"), at("NUT_SODIUM_T3"), at("NUT_SATFAT_T3")]);
    expect(ev.applied.map((r) => r.points)).toEqual([-10, -8, -8]);
    expect(ev.score).toBe(74);
    expect(ev.grade).toBe("Bueno");
  });

  it("fibra y proteína otorgan bonus inclusivos (≥3/6 y ≥5/10)", () => {
    const fiber = (v: number) =>
      ruleIds(evaluateScore(scoreInput({ per100: panel({ added_sugars_g: 21, dietary_fiber_g: v }) }))).filter((r) =>
        r.startsWith("BON_FIBER"),
      );
    expect(fiber(2.999)).toEqual([]);
    expect(fiber(3)).toEqual([at("BON_FIBER")]);
    expect(fiber(5.999)).toEqual([at("BON_FIBER")]);
    expect(fiber(6)).toEqual([at("BON_FIBER")]);

    const evAt3 = evaluateScore(scoreInput({ per100: panel({ added_sugars_g: 21, dietary_fiber_g: 3 }) }));
    expect(evAt3.applied.find((r) => r.ruleId.startsWith("BON_FIBER"))?.points).toBe(2);
    const evAt6 = evaluateScore(scoreInput({ per100: panel({ added_sugars_g: 21, dietary_fiber_g: 6 }) }));
    expect(evAt6.applied.find((r) => r.ruleId.startsWith("BON_FIBER"))?.points).toBe(4);

    const protein = (v: number) =>
      evaluateScore(scoreInput({ per100: panel({ added_sugars_g: 21, protein_g: v }) })).applied.filter((r) =>
        r.ruleId.startsWith("BON_PROTEIN"),
      );
    expect(protein(4.999)).toEqual([]);
    expect(protein(5)[0].points).toBe(1);
    expect(protein(9.999)[0].points).toBe(1);
    expect(protein(10)[0].points).toBe(2);
  });

  it("suma penalización nutricional y bonus (100 - 10 + 4 + 2 = 96)", () => {
    const ev = evaluateScore(scoreInput({ per100: panel({ added_sugars_g: 21, dietary_fiber_g: 6, protein_g: 10 }) }));
    expect(ev.applied.map((r) => r.points)).toEqual([-10, 4, 2]);
    expect(ev.score).toBe(96);
    expect(ev.grade).toBe("Excelente");
  });
});

describe("ingredientes, deduplicación por hazard_key y topes", () => {
  it("beneficial +1 (máx. 5), caution -2, harmful -6 y neutral 0", () => {
    const ev = evaluateScore(
      scoreInput({
        per100: panel({ added_sugars_g: 21 }),
        ingredients: [
          ingredient("oats", "beneficial"),
          ingredient("almonds", "beneficial"),
          ingredient("water", "neutral", { hazardKey: null }),
          ingredient("natural_flavors", "caution", { hazardKey: "natural_flavors" }),
          ingredient("bha", "harmful", { hazardKey: "bha" }),
        ],
      }),
    );
    // 100 - 6 (azúcares) - 10 (NUT_SUGAR) - 2 + 2 = 84
    expect(ev.harmfulDistinct).toBe(1);
    const points = Object.fromEntries(ev.applied.map((r) => [r.ruleId, r.points]));
    expect(points[at("ING_BENEFICIAL:oats")]).toBe(1);
    expect(points[at("ING_BENEFICIAL:almonds")]).toBe(1);
    expect(points[at("ING_CAUTION:natural_flavors")]).toBe(-2);
    expect(points[at("ING_HARMFUL:bha")]).toBe(-6);
    expect(ev.applied.some((r) => r.ruleId.includes("water"))).toBe(false);
    expect(ev.score).toBe(84);
  });

  it("limita los bonos de ingredientes a 5 unidades", () => {
    const many = ["a", "b", "c", "d", "e", "f", "g"].map((k) => ingredient(k, "beneficial"));
    const ev = evaluateScore(scoreInput({ ingredients: many }));
    const bonuses = ev.applied.filter((r) => r.dimension === "bonus");
    expect(bonuses).toHaveLength(5);
    expect(bonuses.reduce((s, r) => s + r.points, 0)).toBe(5);
    expect(ev.score).toBe(100);
  });

  it("deduplica por hazard_key y conserva la penalización de mayor magnitud", () => {
    const ev = evaluateScore(
      scoreInput({
        per100: panel({ added_sugars_g: 25, trans_fat_g: 0.2 }),
        ingredients: [
          ingredient("added_sugars", "caution", { hazardKey: "added_sugar" }),
          ingredient("pho", "harmful", { hazardKey: "trans_fat" }),
        ],
      }),
    );
    const ids = ruleIds(ev);
    expect(ids).toContain(at("NUT_SUGAR_T3"));
    expect(ids).toContain(at("NUT_TRANS"));
    expect(ids).not.toContain(at("ING_CAUTION:added_sugars"));
    expect(ids).not.toContain(at("ING_HARMFUL:pho"));
    expect(ids.filter((id) => id.startsWith("NUT_SUGAR"))).toHaveLength(1);
    expect(ids.filter((id) => id.startsWith("NUT_TRANS") || id.includes("pho"))).toHaveLength(1);
    expect(ev.harmfulDistinct).toBe(1);
    expect(ev.hasTransTrigger).toBe(true);
    // 100 - 10 - 15 = 75 -> tope trans 45
    expect(ev.score).toBe(45);
    expect(ids).toContain(at("CAP_TRANS"));
    expect(ev.applied.find((r) => r.ruleId === at("CAP_TRANS"))?.points).toBe(-30);
  });

  it("un ingrediente PHO con 0 g de trans declarados también activa el tope de 45", () => {
    const ev = evaluateScore(
      scoreInput({
        per100: panel({ trans_fat_g: 0 }),
        ingredients: [ingredient("pho", "harmful", { hazardKey: "trans_fat" })],
      }),
    );
    expect(ruleIds(ev)).toEqual([at("ING_HARMFUL:pho"), at("CAP_TRANS")]);
    expect(ev.applied[0].points).toBe(-6);
    expect(ev.applied[1].points).toBe(-49);
    expect(ev.score).toBe(45);
    expect(ev.grade).toBe("Malo");
    expect(ev.hasTransTrigger).toBe(true);
  });

  it("dos o más ingredientes harmful distintos limitan el score a 49", () => {
    const ev = evaluateScore(
      scoreInput({
        ingredients: [ingredient("bha", "harmful", { hazardKey: "bha" }), ingredient("tio2", "harmful", { hazardKey: "tio2" })],
      }),
    );
    expect(ruleIds(ev)).toEqual([at("ING_HARMFUL:bha"), at("ING_HARMFUL:tio2"), at("CAP_HARMFUL_MULTI")]);
    expect(ev.applied.map((r) => r.points)).toEqual([-6, -6, -39]);
    expect(ev.harmfulDistinct).toBe(2);
    expect(ev.score).toBe(49);
    expect(ev.grade).toBe("Malo");
  });

  it("aplica el tope de penalización de ingredientes (-30) antes del tope duro de 49", () => {
    const six = ["bha", "tio2", "nitrites", "potassium_bromate", "ada", "dye_e102"].map((k) =>
      ingredient(k, "harmful", { hazardKey: k }),
    );
    const ev = evaluateScore(scoreInput({ ingredients: six }));
    const ids = ruleIds(ev);
    expect(ev.applied.filter((r) => r.dimension === "ingredient")).toHaveLength(6);
    expect(ids).toContain(at("CAP_INGREDIENT"));
    expect(ev.applied.find((r) => r.ruleId === at("CAP_INGREDIENT"))?.points).toBe(6);
    // 100 - 36 + 6 = 70 -> tope duro 49 (-21)
    expect(ev.applied.find((r) => r.ruleId === at("CAP_HARMFUL_MULTI"))?.points).toBe(-21);
    expect(ev.score).toBe(49);
    expect(ev.applied.reduce((s, r) => s + r.points, 0)).toBe(-51);
  });

  it("no penaliza dos veces el mismo ingrediente (misma key)", () => {
    const ev = evaluateScore(
      scoreInput({
        ingredients: [
          ingredient("bha", "harmful", { hazardKey: "bha" }),
          ingredient("bha", "harmful", { hazardKey: "bha" }),
        ],
      }),
    );
    expect(ev.applied.filter((r) => r.ruleId.startsWith("ING_HARMFUL"))).toHaveLength(1);
    expect(ev.harmfulDistinct).toBe(1);
    expect(ev.score).toBe(94);
  });
});

describe("radar, bonos globales y overrides", () => {
  it("limita la penalización del Radar a -20 tras contar posibles recalls, restricciones y estudios", () => {
    const ev = evaluateScore(
      scoreInput({
        radar: {
          ...CLEAN_RADAR,
          possibleRecallCount: 4,
          restrictedCount: 4,
          negativeStudyCount: 2,
        },
      }),
    );
    const radarRules = ev.applied.filter((r) => r.dimension === "radar");
    expect(radarRules).toHaveLength(10);
    expect(radarRules.reduce((s, r) => s + r.points, 0)).toBe(-78);
    const cap = ev.applied.find((r) => r.ruleId === at("CAP_RADAR"));
    expect(cap?.points).toBe(58);
    expect(ev.applied.reduce((s, r) => s + r.points, 0)).toBe(-20);
    expect(ev.score).toBe(80);
    expect(ev.grade).toBe("Bueno");
  });

  it("aplica como máximo 4 recalls posibles, 4 restricciones, 2 estudios negativos y 2 positivos", () => {
    const ev = evaluateScore(
      scoreInput({
        radar: {
          ...CLEAN_RADAR,
          possibleRecallCount: 9,
          restrictedCount: 9,
          negativeStudyCount: 9,
          positiveCount: 9,
        },
      }),
    );
    expect(ev.applied.filter((r) => r.ruleId.startsWith("RAD_RECALL_POSSIBLE"))).toHaveLength(4);
    expect(ev.applied.filter((r) => r.ruleId.startsWith("RAD_BAN"))).toHaveLength(4);
    expect(ev.applied.filter((r) => r.ruleId.startsWith("RAD_NEGATIVE"))).toHaveLength(2);
    expect(ev.applied.filter((r) => r.ruleId.startsWith("BON_RADAR_POSITIVE"))).toHaveLength(2);
    // -20 de radar (con cap) + 4 de bonos
    expect(ev.score).toBe(84);
  });

  it("tope global de bonos +10: recorta primero Radar, luego ingredientes y luego nutrición", () => {
    // 6 ingredientes beneficiosos -> 5 tras tope por grupo = +5; fibra 6 (+4) + proteína 10 (+2) = +6; total 11.
    const ingredients = ["a", "b", "c", "d", "e", "f"].map((k) => ingredient(k, "beneficial"));
    const ev = evaluateScore(
      scoreInput({
        per100: panel({ added_sugars_g: 21, sodium_mg: 1200, saturated_fat_g: 11, dietary_fiber_g: 6, protein_g: 10 }),
        ingredients,
      }),
    );
    const bonuses = ev.applied.filter((r) => r.dimension === "bonus");
    const sum = bonuses.reduce((s, r) => s + r.points, 0);
    expect(sum).toBe(10);
    // Nutrición intacta (4 + 2); ingredientes recortados de 5 a 4.
    expect(bonuses.filter((r) => r.ruleId.startsWith("BON_FIBER"))[0].points).toBe(4);
    expect(bonuses.filter((r) => r.ruleId.startsWith("BON_PROTEIN"))[0].points).toBe(2);
    const ingBonus = bonuses.filter((r) => r.ruleId.startsWith("ING_BENEFICIAL"));
    expect(ingBonus.reduce((s, r) => s + r.points, 0)).toBe(4);
    // 100 - 26 + 10 = 84
    expect(ev.score).toBe(84);
  });

  it("recorta antes los bonos de Radar cuando el total supera +10", () => {
    const ev = evaluateScore(
      scoreInput({
        per100: panel({ added_sugars_g: 21, dietary_fiber_g: 6, protein_g: 10 }),
        ingredients: ["a", "b", "c", "d", "e"].map((k) => ingredient(k, "beneficial")),
        radar: { ...CLEAN_RADAR, positiveCount: 2 },
      }),
    );
    // Nutrición +6, ingredientes +5, radar +4 = 15 -> recorta 4 de radar y 1 de ingredientes => 10.
    const bonuses = ev.applied.filter((r) => r.dimension === "bonus");
    expect(bonuses.reduce((s, r) => s + r.points, 0)).toBe(10);
    expect(bonuses.filter((r) => r.bonusGroup === "radar")).toHaveLength(0);
    expect(bonuses.filter((r) => r.bonusGroup === "nutrition").reduce((s, r) => s + r.points, 0)).toBe(6);
    expect(bonuses.filter((r) => r.bonusGroup === "ingredient").reduce((s, r) => s + r.points, 0)).toBe(4);
    // 100 - 10 + 10 = 100
    expect(ev.score).toBe(100);
  });

  it("un retiro activo confirmado fuerza score ≤ 15 y grade_label 'Retiro activo'", () => {
    const ev = evaluateScore(scoreInput({ radar: { ...CLEAN_RADAR, recallConfirmed: true } }));
    expect(ev.score).toBe(15);
    expect(ev.grade).toBe("Retiro activo");
    expect(ruleIds(ev)).toEqual([at("OVERRIDE_RECALL")]);
    expect(ev.applied[0].dimension).toBe("override");
    expect(ev.applied[0].points).toBe(-85);
    expect(ev.recallConfirmed).toBe(true);
  });

  it("el override de retiro confirmado también se aplica si el score base es menor que 15", () => {
    const many = ["bha", "tio2", "nitrites", "potassium_bromate", "ada", "dye_e102"].map((k) =>
      ingredient(k, "harmful", { hazardKey: k }),
    );
    const ev = evaluateScore(
      scoreInput({
        ingredients: many,
        radar: { ...CLEAN_RADAR, recallConfirmed: true, possibleRecallCount: 1, restrictedCount: 1 },
      }),
    );
    // Base: 100 - 30 (ingredientes con tope) - 18 (radar) = 52 -> cap 49 (2+ harmful) -> override 15.
    expect(ev.score).toBe(15);
    expect(ev.grade).toBe("Retiro activo");
    expect(ruleIds(ev)).toContain(at("CAP_HARMFUL_MULTI"));
    expect(ruleIds(ev)).toContain(at("OVERRIDE_RECALL"));
  });
});

describe("datos insuficientes y veredicto provisional", () => {
  it("sin nutrición (N=0): score null, Datos insuficientes y sin reglas aplicadas", () => {
    const ev = evaluateScore(
      scoreInput({
        completeness: { ...FULL_COMPLETENESS, nutrition: 0 },
        ingredients: [ingredient("bha", "harmful", { hazardKey: "bha" })],
      }),
    );
    expect(ev.insufficient).toBe(true);
    expect(ev.isProvisional).toBe(true);
    expect(ev.score).toBeNull();
    expect(ev.grade).toBe("Datos insuficientes");
    expect(ev.applied).toEqual([]);
  });

  it("sin ingredientes (I=0): score null", () => {
    const ev = evaluateScore(scoreInput({ completeness: { ...FULL_COMPLETENESS, ingredients: 0 } }));
    expect(ev.score).toBeNull();
    expect(ev.grade).toBe("Datos insuficientes");
  });

  it("completitud < 0.60: score null aunque N e I sean > 0", () => {
    const ev = evaluateScore(
      scoreInput({ completeness: { nutrition: 0.5, ingredients: 0.5, identity: 0.5, label: 0, radar: 0 } }),
    );
    expect(ev.completeness).toBeCloseTo(0.4, 6);
    expect(ev.insufficient).toBe(true);
    expect(ev.score).toBeNull();
    expect(ev.grade).toBe("Datos insuficientes");
  });

  it("0.60 ≤ completitud < 0.80: score válido marcado como provisional", () => {
    const ev = evaluateScore(
      scoreInput({ completeness: { nutrition: 0.5, ingredients: 1, identity: 1, label: 0, radar: 0 } }),
    );
    expect(ev.completeness).toBeCloseTo(0.625, 6);
    expect(ev.insufficient).toBe(false);
    expect(ev.isProvisional).toBe(true);
    expect(ev.score).toBe(100);
    expect(ev.grade).toBe("Excelente");
  });

  it("completitud ≥ 0.80: veredicto firme", () => {
    const ev = evaluateScore(
      scoreInput({ completeness: { nutrition: 1, ingredients: 1, identity: 0, label: 1, radar: 0.5 } }),
    );
    expect(ev.completeness).toBeCloseTo(0.8, 6);
    expect(ev.isProvisional).toBe(false);
    expect(ev.score).toBe(100);
  });

  it("retiro confirmado con datos insuficientes: score null pero grade 'Retiro activo'", () => {
    const ev = evaluateScore(
      scoreInput({
        completeness: { ...FULL_COMPLETENESS, nutrition: 0 },
        radar: { ...CLEAN_RADAR, recallConfirmed: true },
      }),
    );
    expect(ev.insufficient).toBe(true);
    expect(ev.score).toBeNull();
    expect(ev.grade).toBe("Retiro activo");
    expect(ev.applied).toEqual([]);
  });
});

describe("renderVerdict localizado (ES/EN)", () => {
  const twoHarmful = scoreInput({
    ingredients: [ingredient("bha", "harmful", { hazardKey: "bha" }), ingredient("tio2", "harmful", { hazardKey: "tio2" })],
  });
  const ev = evaluateScore(twoHarmful);

  it("mantiene score y grade_label canónicos y traduce headline, pros/contras y breakdown", () => {
    const es = renderVerdict(ev, "es", FULL_COMPLETENESS);
    const en = renderVerdict(ev, "en", FULL_COMPLETENESS);

    for (const v of [es, en]) {
      expect(v.score_0_to_100).toBe(49);
      expect(v.grade_label).toBe("Malo");
      expect(v.is_provisional).toBe(false);
      expect(v.data_completeness).toBe(1);
      expect(v.score_breakdown).toHaveLength(3);
      expect(v.cons.length).toBeGreaterThan(0);
    }

    expect(es.headline).toBe("Varios ingredientes o nutrientes juegan en contra.");
    expect(en.headline).toBe("Several ingredients or nutrients work against it.");
    expect(es.pros).toEqual([]);
    expect(en.pros).toEqual([]);

    expect(es.score_breakdown.map((b) => b.label)).toEqual([
      "Ingrediente en alerta roja",
      "Ingrediente en alerta roja",
      "Tope por múltiples ingredientes en alerta roja",
    ]);
    expect(en.score_breakdown.map((b) => b.label)).toEqual([
      "Red-flag ingredient",
      "Red-flag ingredient",
      "Multiple red-flag ingredients cap",
    ]);
    expect(es.better_alternatives_tip).toMatch(/^Mejor alternativa:/);
    expect(en.better_alternatives_tip).toMatch(/^Better alternative:/);
    expect(es.better_alternatives_tip).toContain("sin colorantes");
    expect(en.better_alternatives_tip).toContain("without red-flag colours");
  });

  it("traduce el veredicto de datos insuficientes y pide la parte que falta", () => {
    const insufficient = evaluateScore(
      scoreInput({ completeness: { ...FULL_COMPLETENESS, nutrition: 0 } }),
    );
    const comp = { ...FULL_COMPLETENESS, nutrition: 0 as const };
    const es = renderVerdict(insufficient, "es", comp);
    const en = renderVerdict(insufficient, "en", comp);

    expect(es.score_0_to_100).toBeNull();
    expect(es.grade_label).toBe("Datos insuficientes");
    expect(es.headline).toContain("Faltan datos legibles");
    expect(en.headline).toContain("Not enough legible data");
    expect(es.better_alternatives_tip).toContain("tabla nutricional");
    expect(en.better_alternatives_tip).toContain("nutrition panel");
    expect(es.cons.some((c) => c.includes("tabla nutricional"))).toBe(true);
    expect(en.cons.some((c) => c.includes("nutrition panel"))).toBe(true);
    expect(es.is_provisional).toBe(true);
    expect(es.score_breakdown).toEqual([]);
  });

  it("traduce el veredicto de retiro activo", () => {
    const recallEv = evaluateScore(scoreInput({ radar: { ...CLEAN_RADAR, recallConfirmed: true } }));
    const es = renderVerdict(recallEv, "es", FULL_COMPLETENESS);
    const en = renderVerdict(recallEv, "en", FULL_COMPLETENESS);

    expect(es.grade_label).toBe("Retiro activo");
    expect(en.grade_label).toBe("Retiro activo");
    expect(es.score_0_to_100).toBe(15);
    expect(en.score_0_to_100).toBe(15);
    expect(es.headline).toContain("Retiro activo");
    expect(en.headline).toContain("Active recall");
    expect(es.headline).not.toBe(en.headline);
    expect(es.better_alternatives_tip).toContain("Verifica el lote");
    expect(en.better_alternatives_tip).toContain("Check the lot");
    expect(es.score_breakdown[0].label).toBe("Retiro activo confirmado");
    expect(en.score_breakdown[0].label).toBe("Confirmed active recall");
  });

  it("lista pros con evidencia localizada cuando no hay ingredientes en alerta roja", () => {
    const good = evaluateScore(
      scoreInput({ per100: panel({ added_sugars_g: 21, dietary_fiber_g: 6, protein_g: 10 }) }),
    );
    const es = renderVerdict(good, "es", FULL_COMPLETENESS);
    const en = renderVerdict(good, "en", FULL_COMPLETENESS);
    expect(es.pros.some((p) => p.includes("fibra"))).toBe(true);
    expect(en.pros.some((p) => p.includes("fiber"))).toBe(true);
    expect(es.pros.some((p) => p.includes("proteína"))).toBe(true);
    expect(en.pros.some((p) => p.includes("protein"))).toBe(true);
    expect(es.pros[0]).toContain("Sin ingredientes en alerta roja");
    expect(en.pros[0]).toContain("No red-flag ingredients");
    expect(es.headline).toBe("Una elección sólida según lo que muestra la etiqueta.");
    expect(en.headline).toBe("A solid choice based on what the label shows.");
  });
});

describe("v2.0 perfil y contexto (regresión)", () => {
  const emptyFlags = {
    allergenFlags: [],
    strictSodium: false,
    strictAddedSugar: false,
    strictRefinedCarbs: false,
    strictCaffeine: false,
    strictArtificialSweeteners: false,
    strictSyntheticColors: false,
    goalPostWorkout: false,
    isChild: false,
    isSenior: false,
    isPregnant: false,
  };

  it("no marca profileApplied cuando no hay flags ni override activos", () => {
    const ev = evaluateScore(scoreInput());
    expect(ev.profileApplied).toBe(false);
    const verdict = renderVerdict(ev, "es", FULL_COMPLETENESS);
    expect(verdict.profile_applied).toBe(false);
    expect(verdict.profile_flags).toBeNull();
  });

  it("no dispara falso positivo de alérgeno para gluten/cacahuetes cuando no están en los ingredientes", () => {
    const ev = evaluateScore(
      scoreInput({
        ingredients: [{ key: "water", rating: "neutral", hazardKey: null, names: { es: "Agua", en: "Water" }, rawName: "Water" }],
        profileFlags: { ...emptyFlags, allergenFlags: ["gluten", "peanuts", "cacahuetes"] },
      }),
    );
    expect(ev.score).toBe(100);
    expect(ev.applied.some((r) => r.ruleId.startsWith("OVERRIDE_ALLERGEN"))).toBe(false);
  });

  it("activa override a 0 cuando el alérgeno sí está presente en ingredientes", () => {
    const ev = evaluateScore(
      scoreInput({
        ingredients: [{ key: "peanut", rating: "neutral", hazardKey: null, names: { es: "Maní", en: "Peanut" }, rawName: "Roasted peanuts" }],
        profileFlags: { ...emptyFlags, allergenFlags: ["peanuts"] },
      }),
    );
    expect(ev.score).toBe(0);
    expect(ev.applied.some((r) => r.ruleId.startsWith("OVERRIDE_ALLERGEN"))).toBe(true);
  });

  it("contextOverride targetUser prevalece sobre profileFlags.isChild === false", () => {
    const ev = evaluateScore(
      scoreInput({
        profileFlags: emptyFlags,
        contextOverride: {
          targetUser: "child_4_12",
          extraAllergens: [],
          goalOverride: null,
          rawTranscript: "es para un niño",
          extractedAt: "2027-01-01T12:00:00.000Z",
        },
      }),
    );
    expect(ev.profileApplied).toBe(true);
    expect(ev.contextOverrideApplied).toBe(true);
    expect(ev.effectiveFlags?.isChild).toBe(true);
    const verdict = renderVerdict(ev, "es", FULL_COMPLETENESS);
    expect(verdict.profile_flags?.isChild).toBe(true);
  });

  it("sodio estricto usa el mismo hazardKey que sodio base (sin doble penalización)", () => {
    const ev = evaluateScore(
      scoreInput({
        per100: panel({ sodium_mg: 700 }),
        profileFlags: { ...emptyFlags, strictSodium: true },
      }),
    );
    const sodiumRules = ev.applied.filter((r) => r.hazardKey === "sodium");
    expect(sodiumRules).toHaveLength(1);
    expect(sodiumRules[0].ruleId).toContain("NUT_SODIUM_STRICT");
  });
});
