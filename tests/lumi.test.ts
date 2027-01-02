import { describe, expect, it } from "vitest";
import {
  applyLumiEvent,
  emptyProgress,
  getLevelInfo,
  productProgressKey,
  resolveLumiMood,
} from "@/lib/lumi/state";
import { buildLumiQuestions } from "@/lib/lumi/qaEngine";
import { DEMO_BY_ID } from "@/lib/demo/fixtures";
import { buildScan } from "@/lib/engine/buildResults";

function demoResult(id: "granola" | "soda") {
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
  }).es;
}

describe("Lumi state & progression", () => {
  it("deduplica XP diario por GTIN y aplica periodo de gracia de 1 día en la racha", () => {
    let p = emptyProgress("2027-01-01");
    p = applyLumiEvent(p, { kind: "scan", productKey: "gtin:00049000042566", isDemo: false }, "2027-01-01").progress;
    expect(p.xp).toBe(10);
    expect(p.streakDays).toBe(1);

    // Mismo producto el mismo día -> no duplica XP
    p = applyLumiEvent(p, { kind: "scan", productKey: "gtin:00049000042566", isDemo: false }, "2027-01-01").progress;
    expect(p.xp).toBe(10);

    // Día de descanso (diff = 2) -> mantiene y avanza la racha sin penalizar
    p = applyLumiEvent(p, { kind: "scan", productKey: "gtin:00040000516316", isDemo: false }, "2027-01-03").progress;
    expect(p.streakDays).toBe(2);
    expect(p.xp).toBe(20);
  });

  it("desbloquea insignias al explorar sellos, reclamos y hacer un reemplazo saludable", () => {
    let p = emptyProgress("2027-01-01");
    for (let i = 0; i < 3; i++) {
      p = applyLumiEvent(p, { kind: "label_explore", category: "certification" }, "2027-01-01").progress;
    }
    expect(p.unlockedBadges).toContain("seal_spotter");
    for (let i = 0; i < 3; i++) {
      p = applyLumiEvent(p, { kind: "label_explore", category: "promotion" }, "2027-01-01").progress;
    }
    expect(p.unlockedBadges).toContain("hype_detector");
    p = applyLumiEvent(p, { kind: "healthy_swap" }, "2027-01-01").progress;
    expect(p.unlockedBadges).toContain("cart_alchemist");
    expect(getLevelInfo(p.xp).level).toBeGreaterThanOrEqual(2);
  });

  it("normaliza UPC-A (12) y EAN-13 (13) al generar la clave de progreso", () => {
    const a = demoResult("granola");
    const b = structuredClone(a);
    a.product_identity.barcode = "049000042566";
    b.product_identity.barcode = "0049000042566";
    expect(productProgressKey(a)).toBe(productProgressKey(b));
  });

  it("resolveLumiMood reacciona a puntaje alto, puntaje bajo, escaneo y modo offline", () => {
    const granola = demoResult("granola");
    const soda = demoResult("soda");
    expect(
      resolveLumiMood({
        nav: "home", result: granola, needPhoto: false, scanning: false, barcodeLoading: false,
        online: true, basket: [], profileFlags: null, idleSleep: false, lang: "es",
      }).mood,
    ).toBe("celebrate");

    expect(
      resolveLumiMood({
        nav: "home", result: soda, needPhoto: false, scanning: false, barcodeLoading: false,
        online: true, basket: [], profileFlags: null, idleSleep: false, lang: "es",
      }).mood,
    ).toBe("alert");

    expect(
      resolveLumiMood({
        nav: "home", result: null, needPhoto: false, scanning: true, barcodeLoading: false,
        online: true, basket: [], profileFlags: null, idleSleep: false, lang: "es",
      }).mood,
    ).toBe("scanning");

    expect(
      resolveLumiMood({
        nav: "home", result: null, needPhoto: false, scanning: false, barcodeLoading: false,
        online: false, basket: [], profileFlags: null, idleSleep: false, lang: "es",
      }).mood,
    ).toBe("cautious");
  });
});

describe("Lumi contextual Q&A", () => {
  it("genera preguntas reales usando el producto y su radiografía de etiqueta", () => {
    const granola = demoResult("granola");
    const qs = buildLumiQuestions({
      nav: "home",
      result: granola,
      needPhotoAngle: null,
      basket: [],
      history: [],
      profileFlags: null,
      lang: "es",
    });
    expect(qs.some((q) => q.id === "why-score" && q.answer.includes("100/100"))).toBe(true);
    expect(qs.some((q) => q.id === "label-meaning")).toBe(true);
    expect(qs.some((q) => q.id === "profile-check")).toBe(true);
    expect(qs.some((q) => q.id === "safety-check")).toBe(true);
  });

  it("sugiere el peor producto como prioridad de reemplazo en el carrito", () => {
    const qs = buildLumiQuestions({
      nav: "cart",
      result: null,
      needPhotoAngle: null,
      basket: [
        { id: "a", title: "Refresco X", score: 32, grade: "Evitar", thumb: null, ts: 1, sugars: 20, sodium: 50, satfat: 0, beneficial: 0, harmful: 2, ingredients: 5 },
        { id: "b", title: "Granola Y", score: 88, grade: "Excelente", thumb: null, ts: 2, sugars: 4, sodium: 40, satfat: 1, beneficial: 4, harmful: 0, ingredients: 6 },
      ],
      history: [],
      profileFlags: null,
      lang: "es",
    });
    expect(qs[0].id).toBe("cart-swap");
    expect(qs[0].answer).toContain("Refresco X");
    expect(qs[0].action?.payload).toBe("a");
  });
});
