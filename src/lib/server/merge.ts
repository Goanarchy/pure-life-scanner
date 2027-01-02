import type {
  Confidence,
  LabelRadiography,
  ProductIdentity,
  RequestedAngle,
  VisualExtraction,
} from "@/lib/contracts/schemas";
import { computeNutrition } from "@/lib/engine/nutrition";
import type { OffLookup } from "./openfoodfacts";

export type MissingKey = "nutrition" | "ingredients" | "identity" | "barcode" | "net_content" | "dates";

export interface MissingInfo {
  key: MissingKey;
  angle: RequestedAngle;
  blocking: boolean;
}

/**
 * Extracción fusionada: conserva la forma de `VisualExtraction`, pero la
 * identidad puede enriquecerse con Open Food Facts (`barcode_off`), por lo que
 * `verified_via` deja de ser el literal `"label"` del extractor visual.
 */
export type MergedExtraction = Omit<VisualExtraction, "product_identity"> & {
  product_identity: ProductIdentity;
};

export interface MergeOutcome {
  extraction: MergedExtraction;
  offUsed: boolean;
  blockingMissing: MissingKey[];
  missing: MissingKey[];
  requestedAngle: RequestedAngle | null;
}

const CONF_RANK: Record<Confidence, number> = { high: 3, medium: 2, low: 1 };

function nonEmpty(v: string | null | undefined): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s.length > 0 ? s : null;
}

function countNonNull(obj: object): number {
  return Object.values(obj).filter((v) => v !== null && v !== undefined).length;
}

/** Orden determinista de preferencia entre fotos: calidad, nutrición y riqueza. */
function rankExtractions(exs: VisualExtraction[]): VisualExtraction[] {
  return exs
    .map((e, index) => ({
      e,
      index,
      score:
        CONF_RANK[e.scan_quality.confidence] * 10 +
        CONF_RANK[e.nutrition_label.confidence] * 4 +
        countNonNull(e.product_identity) * 1 +
        Math.min(e.ingredients_raw.length, 20) * 0.25 +
        (e.nutrition_label.panel_complete ? 2 : 0),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((x) => x.e);
}

function pickString(ranked: VisualExtraction[], get: (e: VisualExtraction) => string | null): string | null {
  for (const e of ranked) {
    const v = nonEmpty(get(e));
    if (v) return v;
  }
  return null;
}

function nutritionCandidateScore(e: VisualExtraction): number {
  const n = computeNutrition(e.nutrition_label);
  const nonNull = countNonNull(e.nutrition_label.panel_values);
  return (
    (n.n === 1 ? 6 : n.n === 0.5 ? 3 : 0) +
    (e.nutrition_label.panel_basis !== "unknown" ? 2 : 0) +
    (e.nutrition_label.panel_complete ? 2 : 0) +
    (e.nutrition_label.basis_unit !== "unknown" ? 1 : 0) +
    CONF_RANK[e.nutrition_label.confidence] +
    nonNull * 0.1
  );
}

function mergeRadiography(ranked: VisualExtraction[]): LabelRadiography {
  const dates = new Map<string, LabelRadiography["dates_and_lots"][number]>();
  const codes = new Map<string, LabelRadiography["regulatory_and_deposit_codes"][number]>();
  const symbols = new Map<string, LabelRadiography["symbols_and_certifications"][number]>();
  const callouts = new Map<string, LabelRadiography["editorial_and_promos"][number]>();
  const warnings = new Map<string, LabelRadiography["warnings_and_storage"][number]>();

  for (const e of ranked) {
    const r = e.label_radiography;
    for (const d of r.dates_and_lots) {
      const k = `${d.kind}|${d.raw_text.trim().toLowerCase()}`;
      if (!dates.has(k)) dates.set(k, d);
    }
    for (const c of r.regulatory_and_deposit_codes) {
      const k = `${c.code_type}|${c.raw_text.trim().toLowerCase()}`;
      if (!codes.has(k)) codes.set(k, c);
    }
    for (const s of r.symbols_and_certifications) {
      const k = `${s.name_raw.trim().toLowerCase()}|${(s.raw_text ?? "").trim().toLowerCase()}`;
      if (!symbols.has(k)) symbols.set(k, s);
    }
    for (const p of r.editorial_and_promos ?? []) {
      const k = `${p.kind}|${p.raw_text.trim().toLowerCase()}`;
      if (!callouts.has(k)) callouts.set(k, p);
    }
    for (const w of r.warnings_and_storage) {
      const k = `${w.kind}|${w.raw_text.trim().toLowerCase()}`;
      if (!warnings.has(k)) warnings.set(k, w);
    }
  }

  const mfrRanked = [...ranked].sort((a, b) => {
    const sa = countNonNull(a.label_radiography.manufacturer_info);
    const sb = countNonNull(b.label_radiography.manufacturer_info);
    return sb - sa || CONF_RANK[b.label_radiography.manufacturer_info.confidence] - CONF_RANK[a.label_radiography.manufacturer_info.confidence];
  });
  const baseMfr = mfrRanked[0]?.label_radiography.manufacturer_info;
  const pickMfr = (field: "raw_text" | "name" | "address" | "country" | "phone" | "website") =>
    pickString(mfrRanked, (e) => e.label_radiography.manufacturer_info[field]);

  // v2.0: traceability - pick first non-null from ranked
  const trace = ranked.find((e) => 
    e.label_radiography.traceability?.lot_code ||
    e.label_radiography.traceability?.plant_code ||
    e.label_radiography.traceability?.pack_date ||
    e.label_radiography.traceability?.best_by_date ||
    e.label_radiography.traceability?.gtin_gs1
  )?.label_radiography.traceability ?? {
    lot_code: null,
    plant_code: null,
    pack_date: null,
    best_by_date: null,
    gtin_gs1: null,
  };

  return {
    dates_and_lots: [...dates.values()],
    regulatory_and_deposit_codes: [...codes.values()],
    symbols_and_certifications: [...symbols.values()],
    editorial_and_promos: [...callouts.values()],
    warnings_and_storage: [...warnings.values()],
    manufacturer_info: {
      raw_text: pickMfr("raw_text"),
      name: pickMfr("name"),
      address: pickMfr("address"),
      country: pickMfr("country"),
      phone: pickMfr("phone"),
      website: pickMfr("website"),
      confidence: baseMfr?.confidence ?? "low",
    },
    traceability: trace,
  };
}

/** Calcula qué falta en la extracción fusionada (determinista, sin LLM). */
export function computeMissing(extraction: MergedExtraction): MissingInfo[] {
  const missing: MissingInfo[] = [];
  const id = extraction.product_identity;

  if (id.name === null && id.brand === null) {
    missing.push({ key: "identity", angle: "front_of_pack", blocking: true });
  }
  if (extraction.ingredients_raw.length === 0) {
    missing.push({ key: "ingredients", angle: "ingredients_list", blocking: true });
  }
  if (!computeNutrition(extraction.nutrition_label).hasPer100) {
    missing.push({ key: "nutrition", angle: "nutrition_facts", blocking: true });
  }
  if (id.barcode === null) missing.push({ key: "barcode", angle: "barcode", blocking: false });
  if (id.net_content === null) missing.push({ key: "net_content", angle: "front_of_pack", blocking: false });
  if (extraction.label_radiography.dates_and_lots.length === 0) {
    missing.push({ key: "dates", angle: "back_of_pack", blocking: false });
  }
  return missing;
}

/**
 * Fusión determinista de N fotos + OFF + pista de código de barras.
 * - Identidad: primero no-nulo por ranking de calidad; OFF solo rellena huecos.
 * - Nutrición: se elige UNA extracción (nunca se mezclan columnas de fotos distintas).
 * - Ingredientes: lista completa más larga; si ninguna es completa, la más larga.
 */
export function mergeExtractions(
  exs: VisualExtraction[],
  opts: { off?: OffLookup | null; barcodeHint?: string | null } = {},
): MergeOutcome {
  if (exs.length === 0) throw new Error("mergeExtractions requiere al menos una extracción");
  const ranked = rankExtractions(exs);
  const primary = ranked[0];

  const nutritionSource = [...ranked].sort((a, b) => nutritionCandidateScore(b) - nutritionCandidateScore(a))[0];

  const completeLists = ranked.filter((e) => e.ingredients_list_complete && e.ingredients_raw.length > 0);
  const ingredientPool = completeLists.length > 0 ? completeLists : ranked;
  let ingredientSource = ingredientPool[0];
  for (const e of ingredientPool) {
    if (e.ingredients_raw.length > ingredientSource.ingredients_raw.length) ingredientSource = e;
  }

  const barcodeRe = /^\d{8,14}$/;
  const labelBarcode = pickString(ranked, (e) => {
    const b = nonEmpty(e.product_identity.barcode)?.replace(/\s+/g, "") ?? null;
    return b && barcodeRe.test(b) ? b : null;
  });
  const hint = (opts.barcodeHint ?? "").replace(/\D/g, "");
  const hintBarcode = barcodeRe.test(hint) ? hint : null;

  let brand = pickString(ranked, (e) => e.product_identity.brand);
  let name = pickString(ranked, (e) => e.product_identity.name);
  const variant = pickString(ranked, (e) => e.product_identity.variant);
  let category = pickString(ranked, (e) => e.product_identity.category);
  let netContent = pickString(ranked, (e) => e.product_identity.net_content);
  let imageUrl: string | null = null;
  const off = opts.off && opts.off.ok && opts.off.found ? opts.off : null;
  const offBarcode = (off && off.source === "barcode" ? nonEmpty(off.barcode)?.replace(/\D/g, "") ?? null : null);
  const barcode = labelBarcode ?? hintBarcode ?? (offBarcode && /^\d{8,14}$/.test(offBarcode) ? offBarcode : null);

  // Debe calcularse antes de que OFF rellene huecos: si no, un nombre aportado
  // solo por OFF se contaría como identidad vista en la etiqueta.
  const labelIdentityUsed = Boolean(name || brand);
  let offUsed = false;
  if (off) {
    const fromSearch = off.source === "search";
    // Para evitar confundir productos: el resultado por nombre solo aporta imagen.
    // La identidad (nombre/marca/código) se rellena únicamente con match por código de barras.
    if (!fromSearch) {
      if (!brand && off.brand) { brand = off.brand; offUsed = true; }
      if (!name && off.name) { name = off.name; offUsed = true; }
      if (!category && off.category) { category = off.category; offUsed = true; }
      if (!netContent && off.netContent) { netContent = off.netContent; offUsed = true; }
    } else {
      // solo imagen (y categoría si no hay ninguna) desde búsqueda por nombre
      if (!category && off.category && !name && !brand) { category = off.category; }
    }
    imageUrl = off.imageUrl ?? null;
  }

  const fromSearch = off?.source === "search";
  const verifiedVia = offUsed
    ? (fromSearch ? "label" : (labelIdentityUsed ? "barcode_off+label" : "barcode_off"))
    : "label";
  const identity: ProductIdentity = {
    brand,
    name,
    variant,
    category,
    barcode,
    net_content: netContent,
    image_url: imageUrl,
    verified_via: verifiedVia,
  };

  const ingredients = ingredientSource.ingredients_raw.map((s) => s.trim()).filter((s) => s.length > 0);
  const merged: MergedExtraction = {
    scan_quality: {
      confidence: primary.scan_quality.confidence,
      needs_additional_photo: false,
      additional_photo_reason: null,
      requested_angle: null,
    },
    product_identity: { ...identity },
    label_radiography: mergeRadiography(ranked),
    nutrition_label: nutritionSource.nutrition_label,
    ingredients_raw: ingredients,
    ingredients_list_complete:
      completeLists.length > 0 ? ingredientSource.ingredients_list_complete : false,
  };

  const missingInfo = computeMissing(merged);
  const coreMissing = missingInfo.filter((m) => m.blocking);
  const suggestedAngle =
    coreMissing[0]?.angle ??
    missingInfo.find((m) => m.key === "barcode")?.angle ??
    missingInfo[0]?.angle ??
    null;

  const llmReason =
    (coreMissing.length > 0 || missingInfo.length > 0)
      ? exs.map((e) => nonEmpty(e.scan_quality.additional_photo_reason)).find((r) => r !== null) ?? null
      : null;

  merged.scan_quality = {
    confidence: primary.scan_quality.confidence,
    needs_additional_photo: missingInfo.length > 0,
    additional_photo_reason: missingInfo.length > 0 ? llmReason : null,
    requested_angle: suggestedAngle,
  };

  return {
    extraction: merged,
    offUsed,
    blockingMissing: coreMissing.map((m) => m.key),
    missing: missingInfo.map((m) => m.key),
    requestedAngle: suggestedAngle,
  };
}





