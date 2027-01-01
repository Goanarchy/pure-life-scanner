import { describe, expect, it } from "vitest";
import { ScanResultSchema, type VisualExtraction } from "@/lib/contracts/schemas";
import { DEMO_BY_ID } from "@/lib/demo/fixtures";
import {
  buildCuratedRestrictions,
  buildScan,
  makeEmptyIdentity,
  makeEmptyRadiography,
  resolveIngredients,
  type BuiltScan,
} from "@/lib/engine/buildResults";
import type { RadarRunMeta } from "@/lib/engine/radarTypes";

const ROOT_KEYS = [
  "deterministic_verdict",
  "global_intelligence",
  "ingredients_audit",
  "label_radiography",
  "nutrition_analysis",
  "product_identity",
  "scan_quality",
];

function buildFixture(id: string, mutate?: (ex: VisualExtraction) => void): BuiltScan {
  const fixture = DEMO_BY_ID.get(id);
  if (!fixture) throw new Error(`Fixture desconocida: ${id}`);
  const ex = structuredClone(fixture.extraction);
  mutate?.(ex);
  const curated = buildCuratedRestrictions(resolveIngredients(ex.ingredients_raw));
  const radarMeta: RadarRunMeta = {
    lastCheckedAt: "2026-12-31T12:00:00.000Z",
    factor: fixture.radarFactor,
    webConfigured: true,
    webOk: true,
    openFdaOk: true,
    demo: true,
    notes: fixture.radarNotes,
  };
  return buildScan({
    quality: ex.scan_quality,
    identity: ex.product_identity,
    radiography: ex.label_radiography,
    nutritionExtraction: ex.nutrition_label,
    ingredientsRaw: ex.ingredients_raw,
    ingredientsListComplete: ex.ingredients_list_complete,
    radarItems: [...curated, ...fixture.radarItems],
    radarMeta,
  });
}

describe("resolveIngredients y restricciones curadas", () => {
  it("resuelve ingredientes, limpia espacios y extrae cÃ³digos E", () => {
    const resolved = resolveIngredients(["  Tartrazine (E102)  ", "   ", "Whole grain oats"]);
    expect(resolved).toHaveLength(2);
    expect(resolved[0].tidyName).toBe("Tartrazine (E102)");
    expect(resolved[0].eCodes).toEqual(["E102"]);
    expect(resolved[0].entry?.id).toBe("dye_e102");
    expect(resolved[1].entry?.id).toBe("oats");
    expect(resolved[1].eCodes).toEqual([]);
  });

  it("genera restricciones curadas solo para ingredientes restringidos y las deduplica", () => {
    const soda = DEMO_BY_ID.get("soda")!;
    const granola = DEMO_BY_ID.get("granola")!;
    const sodaCurated = buildCuratedRestrictions(resolveIngredients(soda.extraction.ingredients_raw));
    expect(sodaCurated).toHaveLength(1);
    expect(sodaCurated[0].category).toBe("restriction");
    expect(sodaCurated[0].curated).toBe(true);
    expect(sodaCurated[0].matchLevel).toBe("not_applicable");
    expect(sodaCurated[0].sourceUrl).toMatch(/^https:\/\//);
    expect(sodaCurated[0].text.es.title).toContain("Colorantes artificiales");
    expect(sodaCurated[0].text.en.title).toContain("Artificial colours");

    expect(buildCuratedRestrictions(resolveIngredients(granola.extraction.ingredients_raw))).toEqual([]);

    // E-171 y E171 son el mismo ingrediente/restricciÃ³n: se deduplica.
    const tio2 = buildCuratedRestrictions(resolveIngredients(["E-171", "E171"]));
    expect(tio2).toHaveLength(1);
    expect(tio2[0].category).toBe("ban");
    expect(tio2[0].text.en.title).toContain("Titanium dioxide");
  });
});

describe("buildScan â€” demo granola (completa, bien formulada)", () => {
  const built = buildFixture("granola");

  it("produce 100 Excelente, firme y con completitud 1", () => {
    expect(built.evaluation.score).toBe(100);
    expect(built.evaluation.grade).toBe("Excelente");
    expect(built.evaluation.isProvisional).toBe(false);
    expect(built.evaluation.insufficient).toBe(false);
    expect(built.es.deterministic_verdict.score_0_to_100).toBe(100);
    expect(built.es.deterministic_verdict.grade_label).toBe("Excelente");
    expect(built.es.deterministic_verdict.data_completeness).toBe(1);
    expect(built.es.deterministic_verdict.is_provisional).toBe(false);
  });

  it("desglosa cada regla aplicada (nutriciÃ³n, ingredientes y bonos)", () => {
    const ids = built.evaluation.applied.map((r) => r.ruleId);
    expect(ids).toContain("NUT_SUGAR_T2@2.0.0"); // 12.5 g azÃºcares aÃ±adidos /100 g
    expect(ids).toContain("NUT_SATFAT_T1@2.0.0"); // 3.75 g saturada /100 g
    expect(ids).toContain("BON_FIBER@2.0.0"); // 10 g fibra /100 g -> +4
    expect(ids).toContain("BON_PROTEIN@2.0.0"); // 12.5 g proteÃ­na /100 g -> +2
    expect(ids).toContain("ING_CAUTION:natural_flavors@2.0.0");
    expect(ids).toContain("ING_BENEFICIAL:oats@2.0.0");
    expect(ids).toContain("ING_BENEFICIAL:almonds@2.0.0");
    expect(ids).toContain("ING_BENEFICIAL:chia_flax@2.0.0");
    // La evidencia positiva del Radar (OMS) aporta +2, pero el tope global de bonos (+10) lo recorta a +1.
    const radarBonus = built.evaluation.applied.find((r) => r.ruleId === "BON_RADAR_POSITIVE_1@2.0.0");
    expect(radarBonus?.points).toBe(1);
    // La miel (added_sugars) comparte hazard_key con NUT_SUGAR: no se penaliza dos veces.
    expect(ids).not.toContain("ING_CAUTION:added_sugars@2.0.0");
    // El aceite de girasol es neutro y la canela/especia concreta tambiÃ©n.
    expect(ids.some((id) => id.includes("sunflower_oil"))).toBe(false);
    expect(ids.some((id) => id.includes("single_spices"))).toBe(false);

    // Penalizaciones: -6 -2 -2 = -10. Bonos: +4 +2 +1 +1 +1 +1 = +10 -> 100.
    expect(built.evaluation.applied.reduce((sum, r) => sum + r.points, 0)).toBe(0);
    expect(built.evaluation.applied.filter((r) => r.dimension === "bonus").reduce((s, r) => s + r.points, 0)).toBe(10);
  });

  it("valida contra ScanResultSchema en ES y EN con las 7 claves raÃ­z exactas", () => {
    const es = ScanResultSchema.parse(built.es);
    const en = ScanResultSchema.parse(built.en);
    expect(Object.keys(es).sort()).toEqual(ROOT_KEYS);
    expect(Object.keys(en).sort()).toEqual(ROOT_KEYS);
    expect(es).toEqual(built.es);
    expect(en).toEqual(built.en);
  });

  it("mantiene grade_label canÃ³nico y localiza headline, notas y nombres de ingredientes", () => {
    const esV = built.es.deterministic_verdict;
    const enV = built.en.deterministic_verdict;
    expect(enV.grade_label).toBe("Excelente");
    expect(enV.score_0_to_100).toBe(esV.score_0_to_100);
    expect(esV.headline).toBe("Una elección sólida según lo que muestra la etiqueta.");
    expect(enV.headline).toBe("A solid choice based on what the label shows.");
    expect(esV.headline).not.toBe(enV.headline);

    const oatsEs = built.es.ingredients_audit.find((i) => i.raw_name === "Whole grain oats")!;
    const oatsEn = built.en.ingredients_audit.find((i) => i.raw_name === "Whole grain oats")!;
    expect(oatsEs.lexicon_id).toBe("oats");
    expect(oatsEs.normalized_name).toBe("Avena integral");
    expect(oatsEn.normalized_name).toBe("Whole oats");
    expect(oatsEs.rating).toBe("beneficial");
    expect(oatsEs.health_impact_note).not.toBe(oatsEn.health_impact_note);
    expect(oatsEs.evidence.length).toBeGreaterThan(0);
    for (const ev of oatsEs.evidence) expect(() => new URL(ev.url)).not.toThrow();

    const honey = built.es.ingredients_audit.find((i) => i.raw_name === "Honey")!;
    expect(honey.lexicon_id).toBe("added_sugars");
    expect(honey.rating).toBe("caution");
    expect(honey.evidence.length).toBeGreaterThan(0);
    expect(honey.deep_dive_detail).toContain("El motor evita penalizar dos veces");
    expect(honey.deep_dive_detail).not.toBe(
      built.en.ingredients_audit.find((i) => i.raw_name === "Honey")!.deep_dive_detail,
    );
  });

  it("normaliza la nutriciÃ³n por 100 g, por porciÃ³n y por envase", () => {
    const n = built.es.nutrition_analysis;
    expect(n.serving_size).toBe("40 g (1/2 taza)");
    expect(n.servings_per_container).toBe(8.5);
    expect(n.basis_unit).toBe("g");
    expect(n.per_serving.energy_kcal).toBe(190);
    expect(n.per_100_units.energy_kcal).toBe(475);
    expect(n.per_100_units.added_sugars_g).toBe(12.5);
    expect(n.per_100_units.dietary_fiber_g).toBe(10);
    expect(n.per_container.energy_kcal).toBeCloseTo(1615, 6);
    expect(n.per_container.vitamin_d_mcg).toBeNull();
    const flagIds = n.red_flags.map((f) => f.rule_id);
    expect(flagIds).toEqual(["NUT_SUGAR", "NUT_SATFAT"]);
    expect(built.en.nutrition_analysis.red_flags[0].label).toBe("Added sugars high");
  });

  it("expone el estado explÃ­cito 'sin alertas' en el Radar de demo", () => {
    const gi = built.es.global_intelligence;
    expect(gi.active_recalls).toEqual([]);
    expect(gi.banned_or_restricted_countries).toEqual([]);
    expect(gi.recent_news).toEqual([]);
    expect(gi.last_checked_at).toBe("2026-12-31T12:00:00.000Z");
    expect(gi.lab_tests_and_studies).toHaveLength(1);
    expect(gi.lab_tests_and_studies[0].sentiment).toBe("positive");
    expect(gi.lab_tests_and_studies[0].title).toContain("OMS");
    expect(built.en.global_intelligence.lab_tests_and_studies[0].title).toContain("WHO");
    expect(gi.lab_tests_and_studies[0].source_url).toBe(
      "https://www.who.int/news-room/fact-sheets/detail/healthy-diet",
    );
    expect(built.radarSignals).toEqual({
      recallConfirmed: false,
      possibleRecallCount: 0,
      restrictedCount: 0,
      negativeStudyCount: 0,
      positiveCount: 1,
    });
  });
});

describe("buildScan â€” demo refresco (ultraprocesado con colorantes)", () => {
  const built = buildFixture("soda");

  it("produce 49 Malo con tope por mÃºltiples ingredientes en alerta roja", () => {
    expect(built.evaluation.score).toBe(49);
    expect(built.evaluation.grade).toBe("Malo");
    expect(built.evaluation.completeness).toBe(1);
    expect(built.es.deterministic_verdict.score_0_to_100).toBe(49);
    expect(built.es.deterministic_verdict.grade_label).toBe("Malo");
    expect(built.es.deterministic_verdict.headline).toBe("Varios ingredientes o nutrientes juegan en contra.");
    expect(built.en.deterministic_verdict.headline).toBe("Several ingredients or nutrients work against it.");
  });

  it("aplica las reglas esperadas y el tope duro", () => {
    expect(built.evaluation.applied.map((r) => r.ruleId)).toEqual([
      "NUT_SUGAR_T3@2.0.0", // 10.8 g azÃºcares aÃ±adidos /100 ml (lÃ­quido > 10)
      "ING_CAUTION:natural_flavors@2.0.0",
      "ING_CAUTION:sodium_benzoate@2.0.0",
      "ING_HARMFUL:dye_e102@2.0.0",
      "ING_HARMFUL:dye_e129@2.0.0",
      "RAD_BAN_1@2.0.0",
      "RAD_NEGATIVE_1@2.0.0",
      "CAP_HARMFUL_MULTI@2.0.0",
    ]);
    const byId = Object.fromEntries(built.evaluation.applied.map((r) => [r.ruleId, r.points]));
    expect(byId["NUT_SUGAR_T3@2.0.0"]).toBe(-10);
    expect(byId["CAP_HARMFUL_MULTI@2.0.0"]).toBe(-14); // 63 -> 49
    expect(built.evaluation.applied.reduce((sum, r) => sum + r.points, 0)).toBe(-51);
    expect(built.radarSignals.restrictedCount).toBe(1);
    expect(built.radarSignals.negativeStudyCount).toBe(1);
  });

  it("valida en ambos idiomas y ubica los hallazgos del Radar en sus secciones", () => {
    expect(() => ScanResultSchema.parse(built.es)).not.toThrow();
    expect(() => ScanResultSchema.parse(built.en)).not.toThrow();
    const giEs = built.es.global_intelligence;
    const giEn = built.en.global_intelligence;
    expect(giEs.active_recalls).toEqual([]);
    expect(giEs.banned_or_restricted_countries).toHaveLength(1);
    expect(giEs.banned_or_restricted_countries[0].title).toContain("Colorantes artificiales");
    expect(giEn.banned_or_restricted_countries[0].title).toContain("Artificial colours");
    expect(giEs.lab_tests_and_studies).toHaveLength(1);
    expect(giEs.lab_tests_and_studies[0].sentiment).toBe("negative");
    expect(giEs.lab_tests_and_studies[0].source_url).toBe("https://eur-lex.europa.eu/eli/reg/2008/1333/oj");
    expect(giEs.recent_news).toEqual([]);
  });

  it("incluye la valoraciÃ³n localizada de cada colorante y del benzoato", () => {
    const dyesEs = built.es.ingredients_audit.filter((i) => i.lexicon_id?.startsWith("dye_"));
    const dyesEn = built.en.ingredients_audit.filter((i) => i.lexicon_id?.startsWith("dye_"));
    expect(dyesEs.map((d) => d.lexicon_id)).toEqual(["dye_e102", "dye_e129"]);
    expect(dyesEs.map((d) => d.normalized_name)).toEqual(["Tartrazina (E102)", "Rojo allura AC (E129)"]);
    expect(dyesEn.map((d) => d.normalized_name)).toEqual(["Tartrazine (E102)", "Allura red AC (E129)"]);
    for (const d of dyesEs) {
      expect(d.rating).toBe("harmful");
      expect(d.regulatory_flags.length).toBeGreaterThan(0);
      expect(d.evidence.length).toBeGreaterThan(0);
    }
    const benzoate = built.es.ingredients_audit.find((i) => i.raw_name === "Sodium benzoate")!;
    expect(benzoate.lexicon_id).toBe("sodium_benzoate");
    expect(benzoate.rating).toBe("caution");
  });
});

describe("buildScan â€” casos de polÃ­tica y datos faltantes", () => {
  it("clasifica BHT (E321) como caution, no como harmful", () => {
    const built = buildFixture("granola", (ex) => {
      ex.ingredients_raw = ["BHT (E321)"];
      ex.ingredients_list_complete = true;
    });
    const audit = built.es.ingredients_audit[0];
    expect(audit.lexicon_id).toBe("bht");
    expect(audit.rating).toBe("caution");
    const ids = built.evaluation.applied.map((r) => r.ruleId);
    expect(ids).toContain("ING_CAUTION:bht@2.0.0");
    expect(ids.some((id) => id.includes("ING_HARMFUL:bht"))).toBe(false);
    expect(built.evaluation.harmfulDistinct).toBe(0);
  });

  it("deja los ingredientes desconocidos como neutrales, sin evidencia inventada", () => {
    const built = buildFixture("granola", (ex) => {
      ex.ingredients_raw = ["Whole grain oats", "Polvo de estrella"];
    });
    const unknownEs = built.es.ingredients_audit[1];
    const unknownEn = built.en.ingredients_audit[1];
    expect(unknownEs.raw_name).toBe("Polvo de estrella");
    expect(unknownEs.normalized_name).toBe("Polvo de estrella");
    expect(unknownEs.rating).toBe("neutral");
    expect(unknownEs.lexicon_id).toBeNull();
    expect(unknownEs.evidence).toEqual([]);
    expect(unknownEs.regulatory_flags).toEqual([]);
    expect(unknownEs.nutritional_value_note).toBe(
      "No clasificado en lexicon v1.0.0; sin seÃ±al de riesgo verificada.",
    );
    expect(unknownEs.deep_dive_detail).toContain("glosario versionado");
    expect(unknownEn.nutritional_value_note).toBe(
      "Not classified in lexicon v1.0.0; no verified risk signal.",
    );
    expect(unknownEn.deep_dive_detail).toContain("versioned, evidence-linked lexicon");
    expect(built.evaluation.applied.some((r) => r.ruleId.includes("Polvo"))).toBe(false);
  });

  it("sin tabla nutricional normalizable devuelve score null y Datos insuficientes", () => {
    const built = buildFixture("granola", (ex) => {
      ex.nutrition_label.panel_basis = "unknown";
    });
    const v = built.es.deterministic_verdict;
    expect(v.score_0_to_100).toBeNull();
    expect(v.grade_label).toBe("Datos insuficientes");
    expect(v.is_provisional).toBe(true);
    expect(v.score_breakdown).toEqual([]);
    expect(v.headline).toContain("Faltan datos legibles");
    expect(built.en.deterministic_verdict.grade_label).toBe("Datos insuficientes");
    expect(built.en.deterministic_verdict.headline).toContain("Not enough legible data");
    expect(() => ScanResultSchema.parse(built.es)).not.toThrow();
  });

  it("sin ingredientes devuelve score null y Datos insuficientes", () => {
    const built = buildFixture("granola", (ex) => {
      ex.ingredients_raw = [];
      ex.ingredients_list_complete = false;
    });
    expect(built.evaluation.insufficient).toBe(true);
    expect(built.es.deterministic_verdict.score_0_to_100).toBeNull();
    expect(built.es.deterministic_verdict.grade_label).toBe("Datos insuficientes");
    expect(built.es.ingredients_audit).toEqual([]);
  });

  it("con lista de ingredientes incompleta pero vÃ¡lida, el veredicto sigue siendo firme (completitud 0.85)", () => {
    const built = buildFixture("granola", (ex) => {
      ex.ingredients_list_complete = false;
    });
    // N=1 (.35) + I=.5 (.15) + D=1 (.15) + L=1 (.10) + R=1 (.10) = .85 -> no provisional.
    expect(built.evaluation.completeness).toBeCloseTo(0.85, 6);
    expect(built.evaluation.isProvisional).toBe(false);
    expect(built.evaluation.score).not.toBeNull();
  });

  it("un retiro confirmado en el Radar fuerza Retiro activo (score â‰¤ 15)", () => {
    const fixture = DEMO_BY_ID.get("granola")!;
    const ex = structuredClone(fixture.extraction);
    const radarMeta: RadarRunMeta = {
      lastCheckedAt: "2026-12-31T12:00:00.000Z",
      factor: 1,
      webConfigured: true,
      webOk: true,
      openFdaOk: true,
      demo: false,
      notes: [],
    };
    const built = buildScan({
      quality: ex.scan_quality,
      identity: ex.product_identity,
      radiography: ex.label_radiography,
      nutritionExtraction: ex.nutrition_label,
      ingredientsRaw: ex.ingredients_raw,
      ingredientsListComplete: ex.ingredients_list_complete,
      radarItems: [
        {
          category: "recall",
          sentiment: "negative",
          date: "2026-12-20",
          sourceName: "openFDA Â· FDA Enforcement Reports",
          sourceUrl: "https://api.fda.gov/food/enforcement.json?search=test",
          matchLevel: "confirmed",
          curated: false,
          text: {
            es: { title: "Retiro de prueba", summary: "Resumen", deepDive: "Detalle" },
            en: { title: "Test recall", summary: "Summary", deepDive: "Detail" },
          },
        },
      ],
      radarMeta,
    });
    expect(built.evaluation.score).toBe(15);
    expect(built.es.deterministic_verdict.score_0_to_100).toBe(15);
    expect(built.es.deterministic_verdict.grade_label).toBe("Retiro activo");
    expect(built.en.deterministic_verdict.grade_label).toBe("Retiro activo");
    expect(built.es.global_intelligence.active_recalls).toHaveLength(1);
    expect(built.es.global_intelligence.active_recalls[0].title).toBe("Retiro de prueba");
    expect(built.en.global_intelligence.active_recalls[0].title).toBe("Test recall");
    expect(built.es.deterministic_verdict.score_breakdown.some((b) => b.rule_id.startsWith("OVERRIDE_RECALL"))).toBe(true);
  });

  it("los helpers vacíos cumplen el contrato", () => {
    expect(makeEmptyIdentity()).toEqual({
      brand: null,
      name: null,
      variant: null,
      category: null,
      barcode: null,
      net_content: null,
      image_url: null,
      verified_via: "none",
    });
    const r = makeEmptyRadiography();
    expect(r.dates_and_lots).toEqual([]);
    expect(r.regulatory_and_deposit_codes).toEqual([]);
    expect(r.symbols_and_certifications).toEqual([]);
    expect(r.warnings_and_storage).toEqual([]);
    expect(r.manufacturer_info.raw_text).toBeNull();
    expect(r.manufacturer_info.confidence).toBe("low");
  });
});

