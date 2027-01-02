import { createHash } from "node:crypto";
import {
  ScanResultSchema,
  type ProductIdentity,
  type ScanQuality,
  type ScanResult,
  type VisualExtraction,
} from "@/lib/contracts/schemas";
import type {
  ErrorEvent,
  PartialRadarEvent,
  RequestPhotoEvent,
  ResultEnvelope,
  ResultMeta,
  ScanImagePayload,
  ScanRequest,
  StageEvent,
  StageId,
  StageStatus,
} from "@/lib/contracts/stream";
import { runWebRadar } from "@/lib/ai/radar";
import { VisionError, extractLabel } from "@/lib/ai/vision";
import { buildCuratedRestrictions, buildScan, resolveIngredients } from "@/lib/engine/buildResults";
import type { RawRadarItem, RadarRunMeta } from "@/lib/engine/radarTypes";
import { DEMO_BY_ID } from "@/lib/demo/fixtures";
import { getEnv } from "./env";
import { mergeExtractions } from "./merge";
import { sameGtin } from "@/lib/shared/gtin";
import { fetchOffProduct, searchOffProductByNameBrand, type OffLookup } from "./openfoodfacts";
import { fetchOpenFdaRecalls } from "./openfda";
import { fetchUpcItemDb, type UpcLookup } from "./upcitemdb";
import { fetchUsdaFood, type UsdaLookup } from "./usda";
import { resolveBrandLogo, type BrandLogoResult } from "./brandAssets";

export class PipelineError extends Error {
  code: string;
  retryable: boolean;
  detail?: string;
  constructor(code: string, detail: string, retryable = false) {
    super(detail);
    this.name = "PipelineError";
    this.code = code;
    this.detail = detail;
    this.retryable = retryable;
  }
}

export type EmitFn = (event: string, data: unknown) => void;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ------------------------------------------------------------------ */
/*  Caché de extracciones por hash de imagen (fotos repetidas)         */
/* ------------------------------------------------------------------ */

const EXTRACTION_CACHE_TTL_MS = 15 * 60 * 1000;
const EXTRACTION_CACHE_MAX = 48;
const extractionCache = new Map<string, { at: number; value: VisualExtraction }>();

function imageKey(img: ScanImagePayload): string {
  return createHash("sha256").update(img.mimeType).update("\0").update(img.base64).digest("hex");
}

function pruneCache(now: number) {
  for (const [k, v] of extractionCache) {
    if (now - v.at > EXTRACTION_CACHE_TTL_MS) extractionCache.delete(k);
  }
  while (extractionCache.size > EXTRACTION_CACHE_MAX) {
    const oldest = extractionCache.keys().next().value;
    if (oldest === undefined) break;
    extractionCache.delete(oldest);
  }
}

async function extractWithCache(
  img: ScanImagePayload,
  signal?: AbortSignal,
): Promise<{ value: VisualExtraction; cached: boolean }> {
  const key = imageKey(img);
  const hit = extractionCache.get(key);
  if (hit && Date.now() - hit.at < EXTRACTION_CACHE_TTL_MS) return { value: hit.value, cached: true };
  const value = await extractLabel({ base64: img.base64, mimeType: img.mimeType }, signal);
  extractionCache.set(key, { at: Date.now(), value });
  pruneCache(Date.now());
  return { value, cached: false };
}

/* ------------------------------------------------------------------ */
/*  Helpers de streaming                                               */
/* ------------------------------------------------------------------ */

function stage(emit: EmitFn, id: StageId, status: StageStatus, detail?: string) {
  const ev: StageEvent = detail === undefined ? { id, status } : { id, status, detail };
  emit("stage", ev);
}

function titlesOf(items: RawRadarItem[], limit = 3): { es: string; en: string }[] {
  return items.slice(0, limit).map((i) => ({ es: i.text.es.title, en: i.text.en.title }));
}

function validateResult(result: { es: unknown; en: unknown }): { es: ScanResult; en: ScanResult } {
  const es = ScanResultSchema.parse(result.es);
  const en = ScanResultSchema.parse(result.en);
  return { es, en };
}

/* ------------------------------------------------------------------ */
/*  Demo                                                               */
/* ------------------------------------------------------------------ */

async function runDemo(body: ScanRequest, emit: EmitFn, isAborted: () => boolean, t0: number): Promise<void> {
  const fixture = DEMO_BY_ID.get(body.demoId ?? "");
  if (!fixture) throw new PipelineError("DEMO_NOT_FOUND", `Muestra demo desconocida: ${body.demoId ?? "(vacío)"}`, false);

  const wait = async (ms: number) => {
    await delay(ms);
    return !isAborted();
  };

  stage(emit, "decode", "active", "demo:fixture");
  if (!(await wait(420))) return;
  stage(emit, "decode", "done", "demo:extraction");

  stage(emit, "audit", "active");
  if (!(await wait(300))) return;
  stage(emit, "audit", "done", "merge:demo");

  stage(emit, "glossary", "active", "lexicon@1.0");
  const curated = buildCuratedRestrictions(resolveIngredients(fixture.extraction.ingredients_raw));
  if (!(await wait(260))) return;
  if (curated.length > 0) {
    const p: PartialRadarEvent = { source: "curated", count: curated.length, titles: titlesOf(curated) };
    emit("partial", p);
  }
  stage(emit, "glossary", "done", `lexicon:${curated.length}`);

  stage(emit, "radar", "active", "demo:radar");
  if (!(await wait(480))) return;
  if (fixture.radarItems.length > 0) {
    const p: PartialRadarEvent = { source: "web", count: fixture.radarItems.length, titles: titlesOf(fixture.radarItems) };
    emit("partial", p);
  }
  stage(emit, "radar", "done", `demo:${fixture.radarItems.length + curated.length}`);

  const radarMeta: RadarRunMeta = {
    lastCheckedAt: new Date().toISOString(),
    factor: fixture.radarFactor,
    webConfigured: true,
    webOk: true,
    openFdaOk: true,
    demo: true,
    notes: fixture.radarNotes,
  };

  const ex = fixture.extraction;
  const built = buildScan({
    quality: ex.scan_quality,
    identity: ex.product_identity,
    radiography: ex.label_radiography,
    nutritionExtraction: ex.nutrition_label,
    ingredientsRaw: ex.ingredients_raw,
    ingredientsListComplete: ex.ingredients_list_complete,
    radarItems: [...curated, ...fixture.radarItems],
    radarMeta,
    // v2.0: aplica perfil/contexto también en demos para pruebas reales
    profileFlags: body.profileFlags,
    contextOverride: body.contextOverride,
  });

  const envelope: ResultEnvelope = {
    result: validateResult({ es: built.es, en: built.en }),
    meta: {
      demo: true,
      provider: "demo",
      elapsedMs: Date.now() - t0,
      images: 1,
      radar: {
        webConfigured: true,
        webOk: true,
        openFdaOk: true,
        curated: curated.length,
        factor: fixture.radarFactor,
        notes: fixture.radarNotes,
      },
      warnings: [
        {
          es: "Modo demo: producto y radar de ejemplo. No es un análisis de un producto real.",
          en: "Demo mode: sample product and radar. This is not an analysis of a real product.",
        },
      ],
      // v2.0 (defaults for demo)
      traceability: {
        lotCodeMatched: false,
        plantCodeMatched: false,
        requestedLotPhoto: false,
        fdaMatchLevel: "none",
      },
      profile: {
        applied: built.evaluation.profileApplied,
        baseScore: built.es.deterministic_verdict.base_score_0_to_100 ?? built.es.deterministic_verdict.score_0_to_100,
        finalScore: built.es.deterministic_verdict.score_0_to_100,
      },
      dataSources: {
        off: false,
        upcitemdb: false,
        usda: false,
        brandLogo: "none",
        openfda: false,
        webRadar: false,
      },
    },
  };
  emit("result", envelope);
}

/* ------------------------------------------------------------------ */
/*  Live                                                               */
/* ------------------------------------------------------------------ */

function barcodeFromExtractions(exs: VisualExtraction[]): string | null {
  for (const e of exs) {
    const b = (e.product_identity.barcode ?? "").replace(/\D/g, "");
    if (/^\d{8,14}$/.test(b)) return b;
  }
  return null;
}

async function runLive(
  body: ScanRequest,
  emit: EmitFn,
  isAborted: () => boolean,
  t0: number,
  signal?: AbortSignal,
): Promise<void> {
  const env = getEnv();
  if (env.forceDemo) {
    throw new PipelineError(
      "DEMO_ONLY",
      "El servidor está configurado en modo demo (FORCE_DEMO=1).",
      false,
    );
  }
  const provider = env.visionProvider;
  if (!provider) {
    throw new PipelineError(
      "VISION_NOT_CONFIGURED",
      "No hay proveedor de visión configurado. Define OPENAI_API_KEY o GEMINI_API_KEY en .env.local y reinicia el servidor.",
      false,
    );
  }
  const images = body.images ?? [];
  if (images.length === 0) throw new PipelineError("NO_IMAGE", "La petición no incluye ninguna imagen.", false);
  if (images.length > 4) throw new PipelineError("TOO_MANY_IMAGES", "Máximo 4 imágenes por análisis.", false);

  const hint = (body.barcodeHint ?? "").replace(/\D/g, "");
  const barcodeHint = /^\d{8,14}$/.test(hint) ? hint : null;
  const model = provider === "openai" ? env.visionModel : env.geminiVisionModel;

  stage(emit, "decode", "active", `${provider}:${model}`);

  // Lookups OFF + UPCitemdb en paralelo con visión si ya tenemos pista de código de barras.
  const offCfg = { baseUrl: env.offBaseUrl, stagingAuth: env.offStagingAuth, cacheTtlMs: env.offCacheTtlMs };
  const offPromise: Promise<OffLookup> | null = barcodeHint
    ? fetchOffProduct(barcodeHint, env.timeouts.lookup, env.offUserAgent, offCfg)
    : null;
  const upcPromise: Promise<UpcLookup> | null = barcodeHint
    ? fetchUpcItemDb(barcodeHint, env.timeouts.lookup, signal)
    : null;

  let extractions: VisualExtraction[];
  try {
    const results = await Promise.all(images.map((img) => extractWithCache(img, signal)));
    extractions = results.map((r) => r.value);
  } catch (err) {
    if (err instanceof VisionError) throw new PipelineError(err.code, err.message, err.retryable);
    throw new PipelineError(
      "VISION_UNKNOWN",
      err instanceof Error ? err.message : "Error desconocido durante la extracción visual.",
      true,
    );
  }
  if (isAborted()) return;

  const labelBarcode = barcodeFromExtractions(extractions);
  const barcode = labelBarcode ?? barcodeHint;
  const hintMismatch = Boolean(labelBarcode && barcodeHint && !sameGtin(labelBarcode, barcodeHint));

  // Resolve OFF & UPCitemdb: si la etiqueta mostró un código distinto al barcodeHint
  // preliminar (p. ej. un producto vecino en el estante), descartamos la precarga y
  // consultamos el código real leído del envase para no mezclar dos productos.
  let off: OffLookup | null = null;
  let upc: UpcLookup | null = null;
  if (hintMismatch && labelBarcode) {
    try { off = await fetchOffProduct(labelBarcode, env.timeouts.lookup, env.offUserAgent, offCfg); } catch { off = null; }
    try { upc = await fetchUpcItemDb(labelBarcode, env.timeouts.lookup, signal); } catch { upc = null; }
  } else {
    if (offPromise) {
      try { off = await offPromise; } catch { off = null; }
    } else if (barcode) {
      try { off = await fetchOffProduct(barcode, env.timeouts.lookup, env.offUserAgent, offCfg); } catch { off = null; }
    }
    if (upcPromise) {
      try { upc = await upcPromise; } catch { upc = null; }
    } else if (barcode && (!off?.imageUrl || !off?.found)) {
      try { upc = await fetchUpcItemDb(barcode, env.timeouts.lookup, signal); } catch { upc = null; }
    }
  }

  if ((!off || !off.found) && !isAborted()) {
    // Fallback: search by extracted name/brand (helps when barcode missing or not in OFF DB)
    const probe = mergeExtractions(extractions, { off: null, barcodeHint: barcode ?? barcodeHint });
    const nm = probe.extraction.product_identity.name;
    const br = probe.extraction.product_identity.brand;
    if (nm || br) {
      try {
        const byName = await searchOffProductByNameBrand({ name: nm, brand: br, barcodeHint: barcode ?? barcodeHint }, env.timeouts.lookup, env.offUserAgent, offCfg);
        if (byName.found) off = byName;
        else if (!off) off = byName; // keep ok=false info if any
      } catch {
        // ignore fallback errors
      }
    }
  }
  if (isAborted()) return;

  const effectiveBarcode = barcode ?? barcodeHint ?? off?.barcode ?? null;
  stage(emit, "decode", "done", `img:${extractions.length}${off?.found ? ` off:${off.source ?? "hit"}` : effectiveBarcode ? " off:miss" : " off:skip"}`);

  stage(emit, "audit", "active");
  const merged = mergeExtractions(extractions, { off, barcodeHint: effectiveBarcode });
  const mergedEx = merged.extraction;

  // Enriquecer foto/identidad con UPCitemdb si OFF no trajo imagen o datos
  if (upc && upc.found) {
    if (!mergedEx.product_identity.image_url && upc.imageUrl) {
      mergedEx.product_identity.image_url = upc.imageUrl;
      mergedEx.product_identity.image_source = "upcitemdb";
    }
    if (!mergedEx.product_identity.brand && upc.brand) mergedEx.product_identity.brand = upc.brand;
    if (!mergedEx.product_identity.name && upc.name) mergedEx.product_identity.name = upc.name;
    if (!mergedEx.product_identity.category && upc.category) mergedEx.product_identity.category = upc.category;
  }
  if (!mergedEx.product_identity.image_source) {
    mergedEx.product_identity.image_source = mergedEx.product_identity.image_url ? "off" : "none";
  }
  stage(emit, "audit", "done", `missing:${merged.missing.length}`);

  const blocking = merged.blockingMissing.filter(
    (k): k is "nutrition" | "ingredients" | "identity" => k === "nutrition" || k === "ingredients" || k === "identity",
  );
  if (blocking.length > 0) {
    const req: RequestPhotoEvent = {
      angle: merged.requestedAngle ?? "front_of_pack",
      reason: mergedEx.scan_quality.additional_photo_reason,
      blocking,
    };
    emit("request_photo", req);
  }
  if (isAborted()) return;

  // Glosario + restricciones curadas (siempre disponibles, sin red).
  stage(emit, "glossary", "active", "lexicon@1.0");
  const glossaryItems: RawRadarItem[] = [];
  {
    const resolved = resolveIngredients(mergedEx.ingredients_raw);
    const curated = buildCuratedRestrictions(resolved);
    glossaryItems.push(...curated);
    if (curated.length > 0) {
      const p: PartialRadarEvent = { source: "curated", count: curated.length, titles: titlesOf(curated) };
      emit("partial", p);
    }
    stage(emit, "glossary", "done", `lexicon:${resolved.length}`);
  }
  if (isAborted()) return;

  /* ------------------------------- Radar ------------------------------- */
  stage(emit, "radar", "active", env.radarProvider ? `${env.radarProvider}:${env.radarProvider === "openai" ? env.radarModel : env.geminiRadarModel}` : "web:off");

  const id: ProductIdentity = mergedEx.product_identity;
  
  // Extraer datos de trazabilidad para matching FSMA 204
  const trace = mergedEx.label_radiography.traceability;
  const lots = mergedEx.label_radiography.dates_and_lots
    .filter((d) => d.kind === "lot_code" || d.kind === "plant_code")
    .map((d) => d.raw_text);
  const plantCodes = trace?.plant_code ? [trace.plant_code] : [];
  const packDates = trace?.pack_date ? [trace.pack_date] : [];
  const bestByDates = trace?.best_by_date ? [trace.best_by_date] : [];

  type FdaOutcome = { ok: boolean; items: RawRadarItem[] };
  const fdaPromise: Promise<FdaOutcome> = fetchOpenFdaRecalls(
    { 
      brand: id.brand, 
      name: id.name, 
      barcodes: id.barcode ? [id.barcode] : [], 
      lots,
      plantCodes,
      packDates,
      bestByDates,
    },
    env.timeouts.lookup,
    env.openfdaKey,
  )
    .then((res): FdaOutcome => {
      if (res.ok && !isAborted()) {
        const p: PartialRadarEvent = { source: "openfda", count: res.items.length, titles: titlesOf(res.items) };
        emit("partial", p);
      }
      return { ok: res.ok, items: res.ok ? res.items : [] };
    })
    .catch((): FdaOutcome => ({ ok: false, items: [] }));

  const webCtx = {
    brand: id.brand,
    name: id.name,
    variant: id.variant,
    category: id.category,
    barcode: id.barcode,
    ingredients: mergedEx.ingredients_raw,
    restrictedCandidates: resolveIngredients(mergedEx.ingredients_raw)
      .filter((r) => r.entry?.restriction)
      .map((r) => r.entry?.names.en ?? r.tidyName),
    today: new Date().toISOString().slice(0, 10),
  };

  type WebOutcome = { ok: boolean; items: RawRadarItem[]; error?: string; dropped: number; source?: "grounding" | "news_rss" | "none" };
  const webPromise: Promise<WebOutcome> = runWebRadar(webCtx)
    .then((res): WebOutcome => {
      if (res.ok && !isAborted()) {
        const p: PartialRadarEvent = { source: "web", count: res.items.length, titles: titlesOf(res.items) };
        emit("partial", p);
      }
      return { ok: res.ok, items: res.ok ? res.items : [], error: res.error, dropped: res.dropped, source: res.source };
    })
    .catch((): WebOutcome => ({ ok: false, items: [], error: "radar_exception", dropped: 0, source: "none" }));

  const logoPromise: Promise<BrandLogoResult> = resolveBrandLogo(
    { brand: id.brand, website: mergedEx.label_radiography.manufacturer_info.website },
    2800,
    signal,
  ).catch((): BrandLogoResult => ({ url: null, source: "none" }));

  const needUsda =
    merged.blockingMissing.includes("nutrition") || merged.blockingMissing.includes("ingredients");
  const usdaPromise: Promise<UsdaLookup | null> = needUsda
    ? fetchUsdaFood(
        { barcode: id.barcode, brand: id.brand, name: id.name },
        env.usdaKey,
        env.timeouts.lookup,
        signal,
      ).catch(() => null)
    : Promise.resolve(null);

  const [webOutcome, fdaOutcome, logoResult, usdaOutcome] = await Promise.all([
    webPromise,
    fdaPromise,
    logoPromise,
    usdaPromise,
  ]);
  if (isAborted()) return;

  if (logoResult.url) {
    id.brand_logo_url = logoResult.url;
    id.brand_logo_source = logoResult.source;
  } else {
    id.brand_logo_source = "none";
  }

  let usdaUsed = false;
  if (merged.blockingMissing.includes("nutrition") && off?.per100) {
    mergedEx.nutrition_label = {
      serving_size_raw: off.servingSize ?? null,
      servings_per_container_raw: null,
      basis_unit: off.basisUnit ?? "g",
      panel_basis: "per_100",
      panel_values: off.per100,
      other_nutrients: [],
      panel_complete: true,
      confidence: "high",
    };
  }
  if (merged.blockingMissing.includes("ingredients") && off?.ingredientsRaw && off.ingredientsRaw.length > 0) {
    mergedEx.ingredients_raw = off.ingredientsRaw;
    mergedEx.ingredients_list_complete = true;
  }
  if (usdaOutcome && usdaOutcome.found) {
    if (!id.brand && usdaOutcome.brand) id.brand = usdaOutcome.brand;
    if (!id.name && usdaOutcome.name) id.name = usdaOutcome.name;
    if (!id.category && usdaOutcome.category) id.category = usdaOutcome.category;
    if (merged.blockingMissing.includes("nutrition") && !off?.per100 && usdaOutcome.per100) {
      mergedEx.nutrition_label = {
        serving_size_raw: usdaOutcome.servingSize,
        servings_per_container_raw: null,
        basis_unit: usdaOutcome.basisUnit,
        panel_basis: "per_100",
        panel_values: usdaOutcome.per100,
        other_nutrients: [],
        panel_complete: true,
        confidence: "medium",
      };
      usdaUsed = true;
    }
    if (merged.blockingMissing.includes("ingredients") && !(off?.ingredientsRaw && off.ingredientsRaw.length > 0) && usdaOutcome.ingredientsRaw.length > 0) {
      mergedEx.ingredients_raw = usdaOutcome.ingredientsRaw;
      mergedEx.ingredients_list_complete = true;
      usdaUsed = true;
    }
  }

  // --- v2.0: Si hay recall possible/confirmed pero no tenemos lote legible, pedir foto de trazabilidad ---
  const hasActiveRecall = fdaOutcome.items.some((i) => i.matchLevel === "possible" || i.matchLevel === "confirmed");
  const hasVisibleLotCode = mergedEx.label_radiography.dates_and_lots.some((d) => d.kind === "lot_code" && d.confidence !== "low");
  const hasVisiblePlantCode = mergedEx.label_radiography.dates_and_lots.some((d) => d.kind === "plant_code" && d.confidence !== "low");
  const hasTraceabilityData = hasVisibleLotCode || hasVisiblePlantCode || trace?.lot_code || trace?.plant_code;

  if (hasActiveRecall && !hasTraceabilityData && !merged.blockingMissing.includes("identity")) {
    // Emitir request_photo específico para lote/planta (sin bloquear el resultado provisional)
    const req: RequestPhotoEvent = {
      angle: "back_of_pack",
      reason: "Se detectó un recall activo para este producto. Necesitamos ver el código de lote/fecha de envasado para confirmar si tu unidad está afectada.",
      blocking: ["traceability"],
      traceabilityReason: "lot_code",
    };
    emit("request_photo", req);
    if (isAborted()) return;
  }

  const webConfigured = Boolean(env.radarProvider);
  const webOk = webOutcome.ok;
  const openFdaOk = fdaOutcome.ok;
  const factor: 0 | 0.5 | 1 = !webConfigured
    ? openFdaOk
      ? 0.5
      : 0
    : webOk && openFdaOk
      ? 1
      : webOk || openFdaOk
        ? 0.5
        : 0;

  const notes: { es: string; en: string }[] = [];
  if (!webConfigured) {
    notes.push({
      es: "La búsqueda web del Radar no tiene proveedor de IA configurado; se muestran el glosario, openFDA y el respaldo de noticias RSS.",
      en: "The Radar web search has no AI provider configured; lexicon, openFDA and the RSS news fallback are shown.",
    });
  } else if (!webOk) {
    notes.push({
      es: "La búsqueda web del Radar falló o agotó el tiempo; se muestran las fuentes oficiales disponibles.",
      en: "The Radar web search failed or timed out; available official sources are shown.",
    });
  } else if (webOutcome.error === "radar_no_citations") {
    notes.push({
      es: "La búsqueda web no devolvió citas verificables; no se incluyeron hallazgos web.",
      en: "The web search returned no verifiable citations; no web findings were included.",
    });
  }
  if (webOk && webOutcome.dropped > 0) {
    notes.push({
      es: `Se descartaron ${webOutcome.dropped} hallazgo(s) web cuya URL no estaba respaldada por una cita de la búsqueda.`,
      en: `${webOutcome.dropped} web finding(s) were dropped because their URL was not backed by a search citation.`,
    });
  }
  if (webOk && webOutcome.source === "news_rss") {
    notes.push({
      es: "La búsqueda web con grounding de IA no está disponible en el plan actual; el Radar web usó titulares RSS públicos (Bing News) verificados por URL y fecha.",
      en: "AI-grounded web search is not available on the current plan; the web Radar used public RSS headlines (Bing News) verified by URL and date.",
    });
  }
  if (!openFdaOk) {
    notes.push({
      es: "No se pudo consultar openFDA (retiros FDA) en este momento.",
      en: "openFDA (FDA recalls) could not be queried right now.",
    });
  }

  const radarItems: RawRadarItem[] = [...glossaryItems, ...webOutcome.items, ...fdaOutcome.items];
  const radarMeta: RadarRunMeta = {
    lastCheckedAt: new Date().toISOString(),
    factor,
    webConfigured,
    webOk,
    openFdaOk,
    demo: false,
    notes,
  };

  const webTag = webOk ? (webOutcome.source === "news_rss" ? "rss" : "ok") : "fail";
  stage(emit, "radar", webOk && openFdaOk ? "done" : webOk || openFdaOk ? "partial" : "error", `web:${webTag} fda:${openFdaOk ? "ok" : "fail"}`);

  const quality: ScanQuality = mergedEx.scan_quality;
  const built = buildScan({
    quality,
    identity: id,
    radiography: mergedEx.label_radiography,
    nutritionExtraction: mergedEx.nutrition_label,
    ingredientsRaw: mergedEx.ingredients_raw,
    ingredientsListComplete: mergedEx.ingredients_list_complete,
    radarItems,
    radarMeta,
    // v2.0
    profileFlags: body.profileFlags,
    contextOverride: body.contextOverride,
  });

  const warnings: { es: string; en: string }[] = [];
  if (mergedEx.scan_quality.confidence === "low") {
    warnings.push({
      es: "La calidad de la foto se marcó como baja. Revisa los datos extraídos o repite la captura con mejor luz.",
      en: "Photo quality was marked as low. Review the extracted data or retake the capture with better light.",
    });
  }
  // Determinar match level de FDA para meta
  const fdaMatchLevel = fdaOutcome.items.some((i) => i.matchLevel === "confirmed") ? "confirmed" :
    fdaOutcome.items.some((i) => i.matchLevel === "possible") ? "possible" : "none";

  const envelope: ResultEnvelope = {
    result: validateResult({ es: built.es, en: built.en }),
    meta: {
      demo: false,
      provider,
      elapsedMs: Date.now() - t0,
      images: images.length,
      radar: {
        webConfigured,
        webOk,
        openFdaOk,
        curated: glossaryItems.length,
        factor,
        notes,
      },
      warnings,
      // v2.0
      traceability: {
        lotCodeMatched: fdaOutcome.items.some((i) => i.matchLevel === "confirmed" && hasVisibleLotCode),
        plantCodeMatched: fdaOutcome.items.some((i) => i.matchLevel === "confirmed" && hasVisiblePlantCode),
        requestedLotPhoto: hasActiveRecall && !hasTraceabilityData,
        fdaMatchLevel,
      },
      profile: {
        applied: built.evaluation.profileApplied,
        baseScore: built.es.deterministic_verdict.base_score_0_to_100 ?? built.es.deterministic_verdict.score_0_to_100,
        finalScore: built.es.deterministic_verdict.score_0_to_100,
      },
      dataSources: {
        off: Boolean(off?.found),
        upcitemdb: Boolean(upc?.found),
        usda: usdaUsed,
        brandLogo: logoResult.source,
        openfda: openFdaOk && fdaOutcome.items.length > 0,
        webRadar: webOk,
      },
    },
  };
  emit("result", envelope);
}

/* ------------------------------------------------------------------ */
/*  Entry point                                                        */
/* ------------------------------------------------------------------ */

export async function runScanPipeline(
  body: ScanRequest,
  emit: EmitFn,
  isAborted: () => boolean,
  signal?: AbortSignal,
): Promise<void> {
  const t0 = Date.now();
  if (body.mode === "demo") {
    await runDemo(body, emit, isAborted, t0);
  } else {
    await runLive(body, emit, isAborted, t0, signal);
  }
}

export function toErrorEvent(err: unknown): ErrorEvent {
  if (err instanceof PipelineError) {
    return { code: err.code, detail: err.detail, retryable: err.retryable };
  }
  return {
    code: "INTERNAL_ERROR",
    detail: err instanceof Error ? err.message : "Error inesperado del servidor.",
    retryable: true,
  };
}

