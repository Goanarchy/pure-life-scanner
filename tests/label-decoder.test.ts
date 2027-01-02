import { describe, expect, it } from "vitest";
import { DEMO_BY_ID } from "@/lib/demo/fixtures";
import { buildScan } from "@/lib/engine/buildResults";
import { decodeLabel } from "@/lib/engine/labelDecoder";
import { VisualExtractionSchema } from "@/lib/contracts/schemas";

function buildDemo(id: string) {
  const f = DEMO_BY_ID.get(id)!;
  return buildScan({
    quality: f.extraction.scan_quality,
    identity: f.extraction.product_identity,
    radiography: f.extraction.label_radiography,
    nutritionExtraction: f.extraction.nutrition_label,
    ingredientsRaw: f.extraction.ingredients_raw,
    ingredientsListComplete: f.extraction.ingredients_list_complete,
    radarItems: f.radarItems,
    radarMeta: {
      lastCheckedAt: "2027-01-01T00:00:00Z",
      factor: 1,
      webConfigured: true,
      webOk: true,
      openFdaOk: true,
      demo: true,
      notes: [],
    },
  });
}

describe("labelDecoder", () => {
  it("separa y explica certificaciones, ediciones de época, reclamos, códigos, fechas y advertencias", () => {
    const built = buildDemo("granola");
    const items = decodeLabel(built.es, "es");
    const cats = new Set(items.map((i) => i.category));

    expect(cats.has("certification")).toBe(true);
    expect(cats.has("seasonal")).toBe(true);
    expect(cats.has("origin")).toBe(true);
    expect(cats.has("code")).toBe(true);
    expect(cats.has("date")).toBe(true);
    expect(cats.has("warning")).toBe(true);
    expect(cats.has("manufacturer")).toBe(true);

    const nonGmo = items.find((i) => i.title.includes("Non-GMO"));
    expect(nonGmo?.trust).toBe("third_party");
    expect(nonGmo?.issuer).toBe("Non-GMO Project");
    expect(nonGmo?.meaning.length).toBeGreaterThan(20);
    expect(nonGmo?.consumerTip.length).toBeGreaterThan(15);

    const seasonal = items.find((i) => i.category === "seasonal");
    expect(seasonal?.trust).toBe("temporal");
    expect(seasonal?.sheetRef?.kind).toBe("callout");
  });

  it("identifica promociones y ediciones de temporada en soda demo y en búsquedas por código de barras", () => {
    const soda = buildDemo("soda");
    const items = decodeLabel(soda.es, "es");
    expect(items.some((i) => i.category === "promotion" && i.rawText.includes("20% más"))).toBe(true);
    expect(items.some((i) => i.category === "seasonal" && i.rawText.includes("Verano"))).toBe(true);

    // Simula un producto cargado solo por código de barras sin radiografía visual
    const bare = structuredClone(DEMO_BY_ID.get("granola")!.extraction);
    bare.product_identity.name = "M&M's Halloween Limited Edition";
    bare.product_identity.variant = "20% more Bonus";
    bare.label_radiography = {
      dates_and_lots: [],
      regulatory_and_deposit_codes: [],
      symbols_and_certifications: [],
      editorial_and_promos: [],
      warnings_and_storage: [],
      manufacturer_info: { raw_text: null, name: null, address: null, country: null, phone: null, website: null, confidence: "low" },
      traceability: { lot_code: null, plant_code: null, pack_date: null, best_by_date: null, gtin_gs1: null },
    };
    const builtBare = buildScan({
      quality: bare.scan_quality,
      identity: bare.product_identity,
      radiography: bare.label_radiography,
      nutritionExtraction: bare.nutrition_label,
      ingredientsRaw: bare.ingredients_raw,
      ingredientsListComplete: true,
      radarItems: [],
      radarMeta: { lastCheckedAt: "2027-01-01T00:00:00Z", factor: 0, webConfigured: false, webOk: false, openFdaOk: false, demo: false, notes: [] },
    });
    const decodedBare = decodeLabel(builtBare.en, "en");
    expect(decodedBare.some((i) => i.category === "seasonal")).toBe(true);
    expect(decodedBare.some((i) => i.category === "promotion")).toBe(true);
  });

  it("mantiene compatibilidad con extracciones antiguas sin editorial_and_promos", () => {
    const legacy = structuredClone(DEMO_BY_ID.get("granola")!.extraction) as Record<string, unknown>;
    delete (legacy.label_radiography as Record<string, unknown>).editorial_and_promos;
    const parsed = VisualExtractionSchema.parse(legacy);
    expect(parsed.label_radiography.editorial_and_promos).toEqual([]);
  });
});
