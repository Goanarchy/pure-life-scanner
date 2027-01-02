import { describe, expect, it } from "vitest";
import { emptyNutrientPanel, type VisualExtraction } from "@/lib/contracts/schemas";
import { DEMO_BY_ID } from "@/lib/demo/fixtures";
import { computeMissing, mergeExtractions } from "@/lib/server/merge";
import type { OffLookup } from "@/lib/server/openfoodfacts";

const base = (): VisualExtraction => structuredClone(DEMO_BY_ID.get("granola")!.extraction);

const EMPTY_MFR = {
  raw_text: null,
  name: null,
  address: null,
  country: null,
  phone: null,
  website: null,
  confidence: "low" as const,
};

const EMPTY_IDENTITY = {
  brand: null,
  name: null,
  variant: null,
  category: null,
  barcode: null,
  net_content: null,
  verified_via: "label" as const,
};

function stripExtras(ex: VisualExtraction): VisualExtraction {
  ex.label_radiography = {
    dates_and_lots: [],
    regulatory_and_deposit_codes: [],
    symbols_and_certifications: [],
    editorial_and_promos: [],
    warnings_and_storage: [],
    manufacturer_info: { ...EMPTY_MFR },
    traceability: {
      lot_code: null,
      plant_code: null,
      pack_date: null,
      best_by_date: null,
      gtin_gs1: null,
    },
  };
  return ex;
}

function emptyNutrition(ex: VisualExtraction): VisualExtraction {
  ex.nutrition_label = {
    serving_size_raw: null,
    servings_per_container_raw: null,
    basis_unit: "g",
    panel_basis: "unknown",
    panel_values: emptyNutrientPanel(),
    other_nutrients: [],
    panel_complete: false,
    confidence: "low",
  };
  return ex;
}

describe("computeMissing", () => {
  it("no reporta nada faltante en la extracciÃ³n completa de granola", () => {
    expect(computeMissing(base())).toEqual([]);
  });

  it("reporta claves faltantes en orden determinista y marca las bloqueantes", () => {
    const ex = base();
    ex.product_identity = { ...EMPTY_IDENTITY };
    ex.ingredients_raw = [];
    ex.ingredients_list_complete = false;
    emptyNutrition(ex);
    ex.label_radiography.dates_and_lots = [];
    expect(computeMissing(ex)).toEqual([
      { key: "identity", angle: "front_of_pack", blocking: true },
      { key: "ingredients", angle: "ingredients_list", blocking: true },
      { key: "nutrition", angle: "nutrition_facts", blocking: true },
      { key: "barcode", angle: "barcode", blocking: false },
      { key: "net_content", angle: "front_of_pack", blocking: false },
      { key: "dates", angle: "back_of_pack", blocking: false },
    ]);
  });

  it("considera identidad suficiente si hay marca aunque falte el nombre; el cÃ³digo de barras no sustituye nombre/marca", () => {
    const ex = base();
    ex.product_identity.name = null;
    expect(computeMissing(ex).some((m) => m.key === "identity")).toBe(false);
    ex.product_identity.brand = null;
    expect(computeMissing(ex).some((m) => m.key === "identity" && m.blocking)).toBe(true);
    ex.product_identity.barcode = "7891000000017";
    // Tener solo el cÃ³digo de barras mantiene la peticiÃ³n de identidad (y no aÃ±ade la de barcode).
    const missing = computeMissing(ex);
    expect(missing.some((m) => m.key === "identity" && m.blocking)).toBe(true);
    expect(missing.some((m) => m.key === "barcode")).toBe(false);
  });

  it("detecta nutriciÃ³n insuficiente aunque haya valores por porciÃ³n sin base normalizable", () => {
    const ex = base();
    ex.nutrition_label.basis_unit = "unknown";
    const missing = computeMissing(ex);
    expect(missing).toContainEqual({ key: "nutrition", angle: "nutrition_facts", blocking: true });
  });
});

describe("mergeExtractions â€” una sola foto", () => {
  it("conserva la extracciÃ³n completa sin cambios y sin pedir mÃ¡s fotos", () => {
    const ex = base();
    const out = mergeExtractions([ex]);
    expect(out.blockingMissing).toEqual([]);
    expect(out.missing).toEqual([]);
    expect(out.requestedAngle).toBeNull();
    expect(out.offUsed).toBe(false);
    expect(out.extraction.scan_quality.needs_additional_photo).toBe(false);
    expect(out.extraction.scan_quality.additional_photo_reason).toBeNull();
    expect(out.extraction.scan_quality.requested_angle).toBeNull();
    expect(out.extraction.product_identity.verified_via).toBe("label");
    expect(out.extraction.nutrition_label).toEqual(ex.nutrition_label);
    expect(out.extraction.ingredients_raw).toEqual(ex.ingredients_raw);
    expect(out.extraction.label_radiography).toEqual(ex.label_radiography);
  });

  it("lanza error si no recibe extracciones", () => {
    expect(() => mergeExtractions([])).toThrow();
  });
});

describe("mergeExtractions â€” mÃºltiples fotos", () => {
  function buildPhotos() {
    // A: foto borrosa del frente; poca calidad, identidad parcial, sin nutriciÃ³n, ingredientes truncados.
    const a = stripExtras(emptyNutrition(base()));
    a.scan_quality = {
      confidence: "low",
      needs_additional_photo: true,
      additional_photo_reason: "La tabla nutricional estÃ¡ borrosa.",
      requested_angle: "nutrition_facts",
    };
    a.product_identity = { ...a.product_identity, brand: "Andes Harvest", name: null, barcode: null, net_content: null, category: null, variant: null };
    a.ingredients_raw = ["Water"];
    a.ingredients_list_complete = false;
    a.label_radiography.dates_and_lots = [
      { kind: "lot_code", raw_text: "L-2741-B", parsed_value: null, confidence: "medium" },
    ];
    a.label_radiography.warnings_and_storage = [
      { kind: "storage", raw_text: "Store in a cool, dry place.", confidence: "medium" },
    ];

    // B: foto nÃ­tida de nutriciÃ³n + nombre; mejor calidad -> extracciÃ³n primaria.
    const b = stripExtras(base());
    b.scan_quality = {
      confidence: "high",
      needs_additional_photo: false,
      additional_photo_reason: null,
      requested_angle: null,
    };
    b.product_identity = { ...b.product_identity, brand: null, name: "Granola Integral", barcode: null, net_content: null, category: "Granola", variant: "Original" };
    b.ingredients_raw = ["Whole grain oats", "Almonds", "Chia seeds"];
    b.ingredients_list_complete = true;
    b.label_radiography.dates_and_lots = [
      { kind: "best_by", raw_text: "VENCE 15 SEP 2027", parsed_value: "2027-09-15", confidence: "high" },
    ];

    // C: foto del dorso con la lista completa mÃ¡s larga (calidad media).
    const c = stripExtras(emptyNutrition(base()));
    c.scan_quality = {
      confidence: "medium",
      needs_additional_photo: false,
      additional_photo_reason: null,
      requested_angle: null,
    };
    c.product_identity = { ...c.product_identity, brand: null, name: null, barcode: null, net_content: null, category: null, variant: null };
    c.ingredients_raw = ["Whole grain oats", "Almonds", "Chia seeds", "Honey", "Cinnamon"];
    c.ingredients_list_complete = true;
    c.label_radiography.dates_and_lots = [
      { kind: "lot_code", raw_text: "L-2741-B", parsed_value: null, confidence: "high" },
    ];

    return { a, b, c };
  }

  it("elige la mejor extracciÃ³n por foto y nunca mezcla columnas nutricionales", () => {
    const { a, b, c } = buildPhotos();
    const out = mergeExtractions([a, b, c]);
    expect(out.extraction.nutrition_label).toEqual(b.nutrition_label);
    expect(out.extraction.nutrition_label.panel_complete).toBe(true);
    expect(out.extraction.scan_quality.confidence).toBe("high");
    // La lista completa mÃ¡s larga gana (C), no la de la extracciÃ³n primaria (B).
    expect(out.extraction.ingredients_raw).toEqual(["Whole grain oats", "Almonds", "Chia seeds", "Honey", "Cinnamon"]);
    expect(out.extraction.ingredients_list_complete).toBe(true);
  });

  it("rellena identidad por ranking de calidad y une radiografÃ­a sin duplicados", () => {
    const { a, b, c } = buildPhotos();
    const out = mergeExtractions([a, b, c]);
    expect(out.extraction.product_identity).toMatchObject({
      brand: "Andes Harvest", // solo A lo tiene
      name: "Granola Integral", // B (mayor calidad)
      variant: "Original",
      category: "Granola",
      barcode: null,
      net_content: null,
      verified_via: "label",
    });
    const r = out.extraction.label_radiography;
    // L-2741-B aparece en A y C (distinta confianza): se conserva la primera segÃºn ranking (C antes que A).
    expect(r.dates_and_lots).toHaveLength(2);
    expect(r.dates_and_lots.map((d) => d.raw_text).sort()).toEqual(["L-2741-B", "VENCE 15 SEP 2027"]);
    expect(r.dates_and_lots.find((d) => d.raw_text === "L-2741-B")?.confidence).toBe("high");
    expect(r.warnings_and_storage).toHaveLength(1);
    expect(r.symbols_and_certifications).toEqual([]);
  });

  it("pide una foto no bloqueante para el cÃ³digo de barras y explica por quÃ©", () => {
    const { a, b, c } = buildPhotos();
    const out = mergeExtractions([a, b, c]);
    expect(out.blockingMissing).toEqual([]);
    expect(out.missing).toEqual(["barcode", "net_content"]);
    expect(out.requestedAngle).toBe("barcode");
    expect(out.extraction.scan_quality.needs_additional_photo).toBe(true);
    expect(out.extraction.scan_quality.requested_angle).toBe("barcode");
    expect(out.extraction.scan_quality.additional_photo_reason).toBe("La tabla nutricional estÃ¡ borrosa.");
  });

  it("marca bloqueantes si falta nutriciÃ³n o ingredientes en todas las fotos", () => {
    const { a, b, c } = buildPhotos();
    emptyNutrition(b);
    emptyNutrition(c);
    a.ingredients_raw = [];
    a.ingredients_list_complete = false;
    b.ingredients_raw = [];
    b.ingredients_list_complete = false;
    c.ingredients_raw = [];
    c.ingredients_list_complete = false;
    const out = mergeExtractions([a, b, c]);
    expect(out.blockingMissing).toEqual(["ingredients", "nutrition"]);
    expect(out.extraction.scan_quality.needs_additional_photo).toBe(true);
    expect(out.extraction.scan_quality.requested_angle).toBe("ingredients_list");
  });

  it("si ninguna lista estÃ¡ marcada como completa, escoge la mÃ¡s larga y la deja como incompleta", () => {
    const { a, b, c } = buildPhotos();
    a.ingredients_list_complete = false;
    b.ingredients_list_complete = false;
    c.ingredients_list_complete = false;
    const out = mergeExtractions([a, b, c]);
    expect(out.extraction.ingredients_raw).toEqual(["Whole grain oats", "Almonds", "Chia seeds", "Honey", "Cinnamon"]);
    expect(out.extraction.ingredients_list_complete).toBe(false);
    expect(out.blockingMissing).toEqual([]);
  });
});

describe("mergeExtractions â€” cÃ³digos de barras, pistas y Open Food Facts", () => {
  const offFull: OffLookup = {
    ok: true,
    found: true,
    barcode: "7891000000017",
    brand: "Off Brand",
    name: "Off Name",
    category: "Off Cat",
    netContent: "500 g",
    imageUrl: null,
    source: "barcode",
  };

  function withEmptyIdentity(): VisualExtraction {
    const ex = base();
    ex.product_identity = { ...EMPTY_IDENTITY, barcode: "7891000000017" };
    return ex;
  }

  it("OFF rellena la identidad ausente y marca verified_via = 'barcode_off'", () => {
    const out = mergeExtractions([withEmptyIdentity()], { off: offFull });
    expect(out.offUsed).toBe(true);
    expect(out.extraction.product_identity).toMatchObject({
      brand: "Off Brand",
      name: "Off Name",
      category: "Off Cat",
      net_content: "500 g",
      barcode: "7891000000017",
      verified_via: "barcode_off",
    });
  });

  it("si la etiqueta aportÃ³ identidad y OFF completÃ³ huecos, marca 'barcode_off+label'", () => {
    const ex = withEmptyIdentity();
    ex.product_identity.brand = "Etiqueta Brand";
    const out = mergeExtractions([ex], { off: offFull });
    expect(out.offUsed).toBe(true);
    expect(out.extraction.product_identity.brand).toBe("Etiqueta Brand"); // la etiqueta nunca se pisa
    expect(out.extraction.product_identity.name).toBe("Off Name");
    expect(out.extraction.product_identity.verified_via).toBe("barcode_off+label");
  });

  it("respeta todos los campos de etiqueta frente a OFF", () => {
    const ex = base();
    const out = mergeExtractions([ex], { off: offFull });
    expect(out.offUsed).toBe(false);
    expect(out.extraction.product_identity.name).toBe(ex.product_identity.name);
    expect(out.extraction.product_identity.brand).toBe("Andes Harvest");
    expect(out.extraction.product_identity.category).toBe("Granola");
    expect(out.extraction.product_identity.net_content).toBe("340 g (8.5 porciones)");
    expect(out.extraction.product_identity.verified_via).toBe("label");
  });

  it("ignora OFF si no se encontrÃ³ o fallÃ³", () => {
    const notFound: OffLookup = { ok: true, found: false, barcode: null, brand: null, name: null, category: null, netContent: null, imageUrl: null, source: null };
    const failed: OffLookup = { ok: false, found: false, barcode: null, brand: null, name: null, category: null, netContent: null, imageUrl: null, source: null };
    for (const off of [notFound, failed]) {
      const out = mergeExtractions([withEmptyIdentity()], { off });
      expect(out.offUsed).toBe(false);
      expect(out.extraction.product_identity.name).toBeNull();
      expect(out.extraction.product_identity.verified_via).toBe("label");
    }
  });

  it("usa barcodeHint vÃ¡lido solo si la etiqueta no mostrÃ³ cÃ³digo", () => {
    const ex = withEmptyIdentity();
    ex.product_identity.barcode = null;
    const fromHint = mergeExtractions([ex], { barcodeHint: "789 1000 000017" });
    expect(fromHint.extraction.product_identity.barcode).toBe("7891000000017");

    const invalidHint = mergeExtractions([ex], { barcodeHint: "123" });
    expect(invalidHint.extraction.product_identity.barcode).toBeNull();

    const labelWins = mergeExtractions([base()], { barcodeHint: "9999999999999" });
    expect(labelWins.extraction.product_identity.barcode).toBe("7891000000017");
  });

  it("un barcodeHint vÃ¡lido permite consultar OFF en el pipeline (aquÃ­ vÃ­a merge directo)", () => {
    const ex = withEmptyIdentity();
    ex.product_identity.barcode = null;
    const out = mergeExtractions([ex], { barcodeHint: "7891000000017", off: offFull });
    expect(out.offUsed).toBe(true);
    expect(out.extraction.product_identity.verified_via).toBe("barcode_off");
  });
});


