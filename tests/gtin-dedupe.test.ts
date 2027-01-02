import { describe, expect, it } from "vitest";
import {
  canonicalGtin,
  expandUpcE,
  isValidGs1CheckDigit,
  sameGtin,
} from "@/lib/shared/gtin";
import {
  findDuplicateHistory,
  mergeHistoryRecord,
  type HistoryRecord,
} from "@/lib/client/history";
import type { ResultEnvelope } from "@/lib/contracts/stream";
import { DEMO_BY_ID } from "@/lib/demo/fixtures";
import { buildScan } from "@/lib/engine/buildResults";

function makeEnv(opts: {
  barcode: string | null;
  brand: string | null;
  name: string | null;
  imageUrl?: string | null;
  demo?: boolean;
  emptyScore?: boolean;
}): ResultEnvelope {
  const fixture = DEMO_BY_ID.get("granola")!;
  const built = buildScan({
    quality: fixture.extraction.scan_quality,
    identity: {
      ...fixture.extraction.product_identity,
      barcode: opts.barcode,
      brand: opts.brand,
      name: opts.name,
      image_url: opts.imageUrl ?? null,
    },
    radiography: fixture.extraction.label_radiography,
    nutritionExtraction: opts.emptyScore
      ? { ...fixture.extraction.nutrition_label, panel_basis: "unknown", basis_unit: "unknown" }
      : fixture.extraction.nutrition_label,
    ingredientsRaw: opts.emptyScore ? [] : fixture.extraction.ingredients_raw,
    ingredientsListComplete: !opts.emptyScore,
    radarItems: [],
    radarMeta: {
      lastCheckedAt: "2027-01-01T00:00:00Z",
      factor: 0.5,
      webConfigured: false,
      webOk: false,
      openFdaOk: true,
      demo: Boolean(opts.demo),
      notes: [],
    },
  });
  return {
    result: { es: built.es, en: built.en },
    meta: {
      demo: Boolean(opts.demo),
      provider: opts.demo ? "demo" : "gemini",
      elapsedMs: 120,
      images: 1,
      radar: { webConfigured: false, webOk: false, openFdaOk: true, curated: 0, factor: 0.5, notes: [] },
      warnings: [],
    },
  };
}

describe("gtin helpers", () => {
  it("valida dígito verificador GS1 para EAN-13, UPC-A, EAN-8 y rechaza lecturas corruptas", () => {
    // Coca-Cola Zero Sugar UPC-A (12 dígitos) y EAN-13 con cero inicial
    expect(isValidGs1CheckDigit("049000042566")).toBe(true);
    expect(isValidGs1CheckDigit("0049000042566")).toBe(true);
    // Coca-Cola EAN-8 real (54491472)
    expect(isValidGs1CheckDigit("54491472")).toBe(true);
    // 1 dígito alterado -> rechazado
    expect(isValidGs1CheckDigit("049000042567")).toBe(false);
    expect(isValidGs1CheckDigit("0049000042561")).toBe(false);
    // Longitudes no GTIN (ej. fechas/lotes) -> rechazados
    expect(isValidGs1CheckDigit("20270515")).toBe(false); // fecha inválida como EAN-8
    expect(isValidGs1CheckDigit("1234567890")).toBe(false);
  });

  it("expande UPC-E y unifica UPC-A vs EAN-13 con sameGtin", () => {
    expect(expandUpcE("04252614")).toBe("042100005264");
    expect(isValidGs1CheckDigit("04252614", "upc_e")).toBe(true);
    expect(canonicalGtin("049000042566")).toBe("00049000042566");
    expect(canonicalGtin("0049000042566")).toBe("00049000042566");
    expect(sameGtin("049000042566", "0049000042566")).toBe(true);
    expect(sameGtin("049000042566", "040000516316")).toBe(false);
  });
});

describe("history deduplication", () => {
  it("detecta duplicados entre UPC-A (12 dígitos) y EAN-13 (13 dígitos)", () => {
    const first = makeEnv({ barcode: "049000042566", brand: "Coca-Cola", name: "Zero Sugar", imageUrl: "https://img/coke.jpg" });
    const rec: HistoryRecord = { id: "rec-1", savedAt: 1000, thumb: "data:image/jpeg;base64,old", result: first.result, meta: first.meta };
    const second = makeEnv({ barcode: "0049000042566", brand: "Coca-Cola", name: "Coca-Cola Zero" });
    expect(findDuplicateHistory([rec], second)?.id).toBe("rec-1");
  });

  it("no fusiona dos productos con códigos de barras válidos distintos", () => {
    const first = makeEnv({ barcode: "049000042566", brand: "Coca-Cola", name: "Zero Sugar" });
    const rec: HistoryRecord = { id: "rec-1", savedAt: 1000, thumb: null, result: first.result, meta: first.meta };
    const other = makeEnv({ barcode: "049000050103", brand: "Coca-Cola", name: "Zero Sugar" });
    expect(findDuplicateHistory([rec], other)).toBeNull();
  });

  it("detecta duplicados por marca+nombre cuando falta el código de barras en una foto", () => {
    const first = makeEnv({ barcode: "040000516316", brand: "m&m's", name: "Milk Chocolate" });
    const rec: HistoryRecord = { id: "rec-mm", savedAt: 1000, thumb: null, result: first.result, meta: first.meta };
    const second = makeEnv({ barcode: null, brand: "M&M's", name: "Milk Chocolate" });
    expect(findDuplicateHistory([rec], second)?.id).toBe("rec-mm");
  });

  it("mergeHistoryRecord conserva id, miniatura previa y resultado con puntaje ante foto borrosa", () => {
    const good = makeEnv({ barcode: "049000042566", brand: "Coca-Cola", name: "Zero Sugar", imageUrl: "https://img/coke.jpg" });
    const existing: HistoryRecord = { id: "keep-me", savedAt: 1000, thumb: "thumb-old", result: good.result, meta: good.meta };
    const blurry = makeEnv({ barcode: "0049000042566", brand: "Coca-Cola", name: "Zero Sugar", emptyScore: true });
    const merged = mergeHistoryRecord(existing, blurry, null);
    expect(merged.id).toBe("keep-me");
    expect(merged.thumb).toBe("thumb-old");
    expect(merged.result.es.deterministic_verdict.score_0_to_100).not.toBeNull();
  });
});
