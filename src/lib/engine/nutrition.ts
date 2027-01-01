import {
  NUTRIENT_KEYS,
  emptyNutrientPanel,
  type NutrientKey,
  type NutrientPanel,
  type NutritionLabelExtraction,
  type NutritionAnalysis,
  type RedFlag,
} from "@/lib/contracts/schemas";
import type { Locale } from "./lexicon";

/* ------------------------------------------------------------------ */
/*  Parseo determinista de porciones y normalización                   */
/* ------------------------------------------------------------------ */

function parseDecimal(raw: string): number | null {
  const m = raw.replace(",", ".").match(/\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Devuelve los gramos o mililitros de una porción a partir de textos como
 * "30 g", "1 cup (240 ml)", "2 rebanadas (56 g)", "1/2 taza (120 ml)".
 * Toma la última medida métrica explícita.
 */
export function parseServingSize(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const re = /(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\b/gi;
  let last: { value: number; unit: string } | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    last = { value: Number(m[1].replace(",", ".")), unit: m[2].toLowerCase() };
  }
  if (!last || !Number.isFinite(last.value)) return null;
  if (last.unit === "kg") return last.value * 1000;
  if (last.unit === "l") return last.value * 1000;
  return last.value;
}

export function parseServingsPerContainer(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const n = parseDecimal(raw);
  return n !== null && n > 0 ? n : null;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function scalePanel(panel: NutrientPanel, factor: number): NutrientPanel {
  const out = emptyNutrientPanel();
  for (const k of NUTRIENT_KEYS) {
    const v = panel[k];
    out[k] = v === null ? null : round4(v * factor);
  }
  return out;
}

/** Rellena identidades deterministas (kJ<->kcal, sal<->sodio) sin inventar datos. */
export function fillDerivedNutrients(panel: NutrientPanel): NutrientPanel {
  const q: NutrientPanel = { ...panel };
  if (q.energy_kcal === null && q.energy_kj !== null) q.energy_kcal = round4(q.energy_kj / 4.184);
  if (q.energy_kj === null && q.energy_kcal !== null) q.energy_kj = round4(q.energy_kcal * 4.184);
  if (q.sodium_mg === null && q.salt_g !== null) q.sodium_mg = round4(q.salt_g * 400);
  if (q.salt_g === null && q.sodium_mg !== null) q.salt_g = round4(q.sodium_mg / 400);
  return q;
}

export interface NutritionComputation {
  serving_size: string | null;
  servings_per_container: number | null;
  basis_unit: "g" | "ml" | "unknown";
  per_serving: NutrientPanel;
  per_container: NutrientPanel;
  per_100_units: NutrientPanel;
  /** 1 = panel completo y normalizable; 0.5 = parcial con base; 0 = sin datos suficientes. */
  n: 0 | 0.5 | 1;
  /** true si per_100_units contiene valores explícitos o derivados de forma fiable. */
  hasPer100: boolean;
  servingGrams: number | null;
}

function hasAnyValue(p: NutrientPanel): boolean {
  return NUTRIENT_KEYS.some((k) => p[k] !== null);
}

/**
 * Convierte la extracción cruda en los tres paneles del contrato raíz.
 * Si el panel es por 100 g/ml, NO se inventa el tamaño de porción ausente:
 * per_serving y per_container quedan vacíos (todo null).
 */
export function computeNutrition(extraction: NutritionLabelExtraction): NutritionComputation {
  const basis = extraction.basis_unit;
  const servingGrams = parseServingSize(extraction.serving_size_raw);
  const servings = parseServingsPerContainer(extraction.servings_per_container_raw);

  const empty = emptyNutrientPanel();
  let perServing = empty;
  let perContainer = empty;
  let per100 = empty;

  if (extraction.panel_basis === "per_serving") {
    perServing = fillDerivedNutrients(extraction.panel_values);
    if (servingGrams && servingGrams > 0) per100 = fillDerivedNutrients(scalePanel(perServing, 100 / servingGrams));
    if (servings) perContainer = fillDerivedNutrients(scalePanel(extraction.panel_values, servings));
  } else if (extraction.panel_basis === "per_100") {
    // Los valores ya están por 100 g/ml (no reescalar identidades).
    per100 = fillDerivedNutrients(extraction.panel_values);
    if (servingGrams && servingGrams > 0) {
      perServing = fillDerivedNutrients(scalePanel(extraction.panel_values, servingGrams / 100));
      if (servings) perContainer = fillDerivedNutrients(scalePanel(extraction.panel_values, (servingGrams * servings) / 100));
    }
  }

  // Completitud nutricional (N)
  let n: 0 | 0.5 | 1 = 0;
  if (basis !== "unknown" && extraction.panel_basis !== "unknown" && hasAnyValue(per100)) {
    const hasEnergy = per100.energy_kcal !== null || per100.energy_kj !== null;
    const coreGroups = [
      per100.added_sugars_g !== null || per100.total_sugars_g !== null,
      per100.sodium_mg !== null || per100.salt_g !== null,
      per100.saturated_fat_g !== null,
      per100.dietary_fiber_g !== null,
      per100.protein_g !== null,
    ].filter(Boolean).length;
    if (hasEnergy && extraction.panel_complete && coreGroups >= 4) n = 1;
    else if (hasEnergy && coreGroups >= 2) n = 0.5;
  }

  const hasPer100 = n > 0 && hasAnyValue(per100) && basis !== "unknown";

  return {
    serving_size: extraction.serving_size_raw,
    servings_per_container: servings,
    basis_unit: basis,
    per_serving: perServing,
    per_container: perContainer,
    per_100_units: per100,
    n,
    hasPer100,
    servingGrams,
  };
}

/* ------------------------------------------------------------------ */
/*  Umbrales (política rules@1.0) y red flags                          */
/* ------------------------------------------------------------------ */

export interface ThresholdTier {
  /** Límite inferior exclusivo del tramo. */
  above: number;
  points: number;
}

export interface NutrientThreshold {
  key: string;
  tiersSolid: ThresholdTier[];
  tiersLiquid: ThresholdTier[];
}

export const SUGAR_TIERS: { solid: ThresholdTier[]; liquid: ThresholdTier[] } = {
  solid: [
    { above: 5, points: -3 },
    { above: 10, points: -6 },
    { above: 20, points: -10 },
  ],
  liquid: [
    { above: 2.5, points: -3 },
    { above: 5, points: -6 },
    { above: 10, points: -10 },
  ],
};

export const SODIUM_TIERS: ThresholdTier[] = [
  { above: 300, points: -2 },
  { above: 600, points: -5 },
  { above: 1000, points: -8 },
];

export const SATFAT_TIERS: ThresholdTier[] = [
  { above: 3, points: -2 },
  { above: 6, points: -5 },
  { above: 10, points: -8 },
];

export const FIBER_BONUS: ThresholdTier[] = [
  { above: 3, points: 2 },
  { above: 6, points: 4 },
];

export const PROTEIN_BONUS: ThresholdTier[] = [
  { above: 5, points: 1 },
  { above: 10, points: 2 },
];

/** Devuelve el tramo más alto superado (comparación estricta >) o null. */
export function pickPenaltyTier(value: number | null, tiers: ThresholdTier[]): { index: number; points: number; above: number } | null {
  if (value === null || !Number.isFinite(value)) return null;
  let last: { index: number; points: number; above: number } | null = null;
  tiers.forEach((t, index) => {
    if (value > t.above) last = { index, points: t.points, above: t.above };
  });
  return last;
}

/** Devuelve el mejor bono alcanzado (comparación >=) o null. */
export function pickBonusTier(value: number | null, tiers: ThresholdTier[]): { index: number; points: number; above: number } | null {
  if (value === null || !Number.isFinite(value)) return null;
  let last: { index: number; points: number; above: number } | null = null;
  tiers.forEach((t, index) => {
    if (value >= t.above) last = { index, points: t.points, above: t.above };
  });
  return last;
}

function num(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, "");
}

/**
 * Red flags legibles para la pestaña de nutrición. No puntúan por sí solos:
 * reflejan los mismos umbrales que el motor de score.
 */
export function computeRedFlags(per100: NutrientPanel, basisUnit: "g" | "ml" | "unknown", lang: Locale): RedFlag[] {
  const flags: RedFlag[] = [];
  const unit = basisUnit === "ml" ? "ml" : "g";
  const es = lang === "es";

  const pushTier = (
    ruleId: string,
    value: number | null,
    tiers: ThresholdTier[],
    nameEs: string,
    nameEn: string,
    unitLabel: string,
    decimals = 0,
  ) => {
    const tier = pickPenaltyTier(value, tiers);
    if (tier === null || value === null) return;
    const severity: "amber" | "red" = tier.index === 0 ? "amber" : "red";
    const formatted = decimals > 0 ? value.toFixed(decimals) : num(value);
    flags.push({
      rule_id: ruleId,
      label: es ? `${nameEs} ${tier.index >= 2 ? "muy alto" : tier.index === 1 ? "alto" : "moderado"}` : `${nameEn} ${tier.index >= 2 ? "very high" : tier.index === 1 ? "high" : "moderate"}`,
      severity,
      detail: es
        ? `${formatted}${unitLabel} por 100 ${unit} (umbral ${num(tier.above)}${unitLabel}).`
        : `${formatted}${unitLabel} per 100 ${unit} (threshold ${num(tier.above)}${unitLabel}).`,
    });
  };

  const useAdded = per100.added_sugars_g !== null;
  const sugarValue = useAdded ? per100.added_sugars_g : per100.total_sugars_g;
  pushTier(
    "NUT_SUGAR",
    sugarValue,
    basisUnit === "ml" ? SUGAR_TIERS.liquid : SUGAR_TIERS.solid,
    useAdded ? "Azúcares añadidos" : "Azúcares totales",
    useAdded ? "Added sugars" : "Total sugars",
    " g",
    1,
  );

  if (sugarValue !== null && sugarValue > (basisUnit === "ml" ? 10 : 20)) {
    const last = flags[flags.length - 1];
    if (last?.rule_id === "NUT_SUGAR") last.severity = "red";
  }

  pushTier("NUT_SODIUM", per100.sodium_mg, SODIUM_TIERS, "Sodio", "Sodium", " mg");
  pushTier("NUT_SATFAT", per100.saturated_fat_g, SATFAT_TIERS, "Grasa saturada", "Saturated fat", " g", 1);

  if (per100.trans_fat_g !== null && per100.trans_fat_g > 0) {
    flags.push({
      rule_id: "NUT_TRANS",
      label: es ? "Grasas trans" : "Trans fat",
      severity: "red",
      detail: es
        ? `${num(per100.trans_fat_g)} g de grasas trans por 100 ${unit} (la etiqueta declara más de 0 g).`
        : `${num(per100.trans_fat_g)} g trans fat per 100 ${unit} (the label declares more than 0 g).`,
    });
  }

  return flags;
}

/** Construye la sección nutrition_analysis del contrato raíz en un idioma. */
export function buildNutritionAnalysis(comp: NutritionComputation, lang: Locale): NutritionAnalysis {
  return {
    serving_size: comp.serving_size,
    servings_per_container: comp.servings_per_container,
    basis_unit: comp.basis_unit,
    per_serving: comp.per_serving,
    per_container: comp.per_container,
    per_100_units: comp.per_100_units,
    red_flags: comp.hasPer100 ? computeRedFlags(comp.per_100_units, comp.basis_unit, lang) : [],
  };
}

/** Convierte un valor de nutriente a texto corto para evidencia. */
export function formatNutrientValue(key: NutrientKey, value: number): string {
  const units: Partial<Record<NutrientKey, string>> = {
    energy_kcal: " kcal",
    energy_kj: " kJ",
    total_fat_g: " g",
    saturated_fat_g: " g",
    trans_fat_g: " g",
    cholesterol_mg: " mg",
    sodium_mg: " mg",
    salt_g: " g",
    total_carbohydrate_g: " g",
    dietary_fiber_g: " g",
    total_sugars_g: " g",
    added_sugars_g: " g",
    protein_g: " g",
    vitamin_d_mcg: " µg",
    calcium_mg: " mg",
    iron_mg: " mg",
    potassium_mg: " mg",
  };
  const v = Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  return `${v}${units[key] ?? ""}`;
}
