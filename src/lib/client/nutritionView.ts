import type {
  GradeLabel,
  NutritionAnalysis,
  NutrientKey,
  NutrientPanel,
  RedFlag,
  ScanResult,
} from "@/lib/contracts/schemas";
import type { DictKey, Locale } from "@/lib/i18n/dictionary";
import {
  FIBER_BONUS,
  PROTEIN_BONUS,
  SATFAT_TIERS,
  SODIUM_TIERS,
  SUGAR_TIERS,
  parseServingsPerContainer,
  parseServingSize,
  pickBonusTier,
  pickPenaltyTier,
  type ThresholdTier,
} from "@/lib/engine/nutrition";

/* ------------------------------------------------------------------ */
/*  Formato numérico                                                   */
/* ------------------------------------------------------------------ */

export function fmtNum(value: number | null | undefined, lang: Locale, maxFrac = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  try {
    return new Intl.NumberFormat(lang === "es" ? "es" : "en", { maximumFractionDigits: maxFrac }).format(value);
  } catch {
    return String(Math.round(value * 10 ** maxFrac) / 10 ** maxFrac);
  }
}

export function fmtDateTime(iso: string, lang: Locale): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat(lang === "es" ? "es" : "en", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return iso;
  }
}

export function fmtTimestamp(ms: number, lang: Locale): string {
  try {
    return new Intl.DateTimeFormat(lang === "es" ? "es" : "en", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString();
  }
}

/* ------------------------------------------------------------------ */
/*  Tonos por grado / rating                                           */
/* ------------------------------------------------------------------ */

export type Tone = "botanical" | "amber" | "crimson" | "coral" | "cyan" | "indigo" | "neutral";

export function gradeTone(grade: GradeLabel): Tone {
  switch (grade) {
    case "Excelente":
    case "Bueno":
      return "botanical";
    case "Regular":
      return "amber";
    case "Malo":
      return "coral";
    case "Evitar":
    case "Retiro activo":
      return "crimson";
    default:
      return "neutral";
  }
}

export function ratingTone(rating: "beneficial" | "neutral" | "caution" | "harmful"): Tone {
  switch (rating) {
    case "beneficial":
      return "botanical";
    case "caution":
      return "amber";
    case "harmful":
      return "crimson";
    default:
      return "neutral";
  }
}

export function ratingLabelKey(rating: "beneficial" | "neutral" | "caution" | "harmful"): DictKey {
  switch (rating) {
    case "beneficial":
      return "rating.beneficial";
    case "caution":
      return "rating.caution";
    case "harmful":
      return "rating.harmful";
    default:
      return "rating.neutral";
  }
}

export function confidenceTone(c: "high" | "medium" | "low"): Tone {
  return c === "high" ? "botanical" : c === "medium" ? "amber" : "crimson";
}

export function sentimentTone(s: "positive" | "negative" | "neutral" | "mixed"): Tone {
  return s === "positive" ? "botanical" : s === "negative" ? "crimson" : s === "mixed" ? "amber" : "neutral";
}

export function categoryKey(cat: string): DictKey {
  switch (cat) {
    case "recall":
      return "cat.recall";
    case "ban":
      return "cat.ban";
    case "restriction":
      return "cat.restriction";
    case "lab_test":
      return "cat.lab_test";
    case "study":
      return "cat.study";
    case "lawsuit":
      return "cat.lawsuit";
    default:
      return "cat.news";
  }
}

export function sentimentKey(s: string): DictKey {
  switch (s) {
    case "positive":
      return "sent.positive";
    case "negative":
      return "sent.negative";
    case "mixed":
      return "sent.mixed";
    default:
      return "sent.neutral";
  }
}

/* ------------------------------------------------------------------ */
/*  Nutrientes: unidades, orden y semáforo                             */
/* ------------------------------------------------------------------ */

export const DISPLAY_NUTRIENTS: NutrientKey[] = [
  "energy_kcal",
  "total_fat_g",
  "saturated_fat_g",
  "trans_fat_g",
  "cholesterol_mg",
  "sodium_mg",
  "salt_g",
  "total_carbohydrate_g",
  "dietary_fiber_g",
  "total_sugars_g",
  "added_sugars_g",
  "protein_g",
  "vitamin_d_mcg",
  "calcium_mg",
  "iron_mg",
  "potassium_mg",
];

export function nutrientLabelKey(key: NutrientKey): DictKey {
  return `nut.k.${key}` as DictKey;
}

export function nutrientUnitKey(key: NutrientKey): DictKey {
  if (key === "energy_kcal") return "nut.u.kcal";
  if (key === "energy_kj") return "nut.u.kJ";
  if (key.endsWith("_mg")) return "nut.u.mg";
  if (key.endsWith("_mcg")) return "nut.u.mcg";
  return "nut.u.g";
}

export function nutrientUnit(key: NutrientKey): string {
  if (key === "energy_kcal") return "kcal";
  if (key === "energy_kj") return "kJ";
  if (key.endsWith("_mg")) return "mg";
  if (key.endsWith("_mcg")) return "µg";
  return "g";
}

export type SemaTone = "low" | "moderate" | "high" | "veryHigh" | "positive" | "neutral" | "flag";

export const SEMA_TONE_CLASS: Record<SemaTone, Tone> = {
  low: "botanical",
  moderate: "amber",
  high: "coral",
  veryHigh: "crimson",
  positive: "botanical",
  neutral: "neutral",
  flag: "crimson",
};

export const SEMA_LABEL_KEY: Record<SemaTone, DictKey> = {
  low: "nut.sema.low",
  moderate: "nut.sema.moderate",
  high: "nut.sema.high",
  veryHigh: "nut.sema.veryHigh",
  positive: "nut.sema.positive",
  neutral: "nut.sema.neutral",
  flag: "nut.sema.flag",
};

export function hasAnyNutrient(p: NutrientPanel): boolean {
  return (Object.keys(p) as NutrientKey[]).some((k) => p[k] !== null);
}

/** Semáforo determinista de un nutriente usando los umbrales de rules@1.0. */
export function semaphoreFor(
  key: NutrientKey,
  per100: NutrientPanel,
  basisUnit: "g" | "ml" | "unknown",
): { tone: SemaTone; value: number | null } {
  const liquid = basisUnit === "ml";
  switch (key) {
    case "added_sugars_g": {
      const v = per100.added_sugars_g;
      return { tone: toneFromPenaltyTier(v, liquid ? SUGAR_TIERS.liquid : SUGAR_TIERS.solid), value: v };
    }
    case "total_sugars_g": {
      if (per100.added_sugars_g !== null) return { tone: "neutral", value: per100.total_sugars_g };
      const v = per100.total_sugars_g;
      return { tone: toneFromPenaltyTier(v, liquid ? SUGAR_TIERS.liquid : SUGAR_TIERS.solid), value: v };
    }
    case "sodium_mg": {
      const v = per100.sodium_mg;
      return { tone: toneFromPenaltyTier(v, SODIUM_TIERS), value: v };
    }
    case "saturated_fat_g": {
      const v = per100.saturated_fat_g;
      return { tone: toneFromPenaltyTier(v, SATFAT_TIERS), value: v };
    }
    case "trans_fat_g": {
      const v = per100.trans_fat_g;
      if (v === null) return { tone: "neutral", value: null };
      return { tone: v > 0 ? "flag" : "low", value: v };
    }
    case "dietary_fiber_g": {
      const v = per100.dietary_fiber_g;
      const bonus = pickBonusTier(v, FIBER_BONUS);
      return { tone: bonus ? "positive" : "neutral", value: v };
    }
    case "protein_g": {
      const v = per100.protein_g;
      const bonus = pickBonusTier(v, PROTEIN_BONUS);
      return { tone: bonus ? "positive" : "neutral", value: v };
    }
    default:
      return { tone: "neutral", value: per100[key] };
  }
}

function toneFromPenaltyTier(value: number | null, tiers: ThresholdTier[]): SemaTone {
  const tier = pickPenaltyTier(value, tiers);
  if (!tier) return "low";
  return tier.index === 0 ? "moderate" : tier.index === 1 ? "high" : "veryHigh";
}

/** Clave de regla que describe el nutriente en la hoja de detalle. */
export function nutrientRuleKey(key: NutrientKey): DictKey | null {
  switch (key) {
    case "added_sugars_g":
    case "total_sugars_g":
      return "nut.sheet.ruleSugar";
    case "sodium_mg":
    case "salt_g":
      return "nut.sheet.ruleSodium";
    case "saturated_fat_g":
      return "nut.sheet.ruleSatfat";
    case "trans_fat_g":
      return "nut.sheet.ruleTrans";
    case "dietary_fiber_g":
      return "nut.sheet.ruleFiber";
    case "protein_g":
      return "nut.sheet.ruleProtein";
    default:
      return null;
  }
}

/** Devuelve los tramos de la regla que aplican al nutriente, con su impacto. */
export function tiersForNutrient(
  key: NutrientKey,
  basisUnit: "g" | "ml" | "unknown",
): { tiers: ThresholdTier[]; bonus: boolean; unitLabel: string } | null {
  const liquid = basisUnit === "ml";
  switch (key) {
    case "added_sugars_g":
    case "total_sugars_g":
      return { tiers: liquid ? SUGAR_TIERS.liquid : SUGAR_TIERS.solid, bonus: false, unitLabel: "g" };
    case "sodium_mg":
      return { tiers: SODIUM_TIERS, bonus: false, unitLabel: "mg" };
    case "saturated_fat_g":
      return { tiers: SATFAT_TIERS, bonus: false, unitLabel: "g" };
    case "dietary_fiber_g":
      return { tiers: FIBER_BONUS, bonus: true, unitLabel: "g" };
    case "protein_g":
      return { tiers: PROTEIN_BONUS, bonus: true, unitLabel: "g" };
    default:
      return null;
  }
}

/** Mapea un red flag del contrato al nutriente que lo originó. */
export function nutrientKeyFromFlag(flag: RedFlag): NutrientKey {
  if (flag.rule_id === "NUT_SUGAR") return "added_sugars_g";
  if (flag.rule_id === "NUT_SODIUM") return "sodium_mg";
  if (flag.rule_id === "NUT_SATFAT") return "saturated_fat_g";
  if (flag.rule_id === "NUT_TRANS") return "trans_fat_g";
  return "energy_kcal";
}

/* ------------------------------------------------------------------ */
/*  Detector de trampas de porción                                     */
/* ------------------------------------------------------------------ */

export interface TrapSignal {
  id: string;
  key: DictKey;
  vars: Record<string, string | number>;
}

export function detectPortionTraps(na: NutritionAnalysis, lang: Locale): TrapSignal[] {
  const out: TrapSignal[] = [];
  const unit = na.basis_unit === "ml" ? "ml" : "g";
  const p100 = na.per_100_units;
  const ps = na.per_serving;
  const pc = na.per_container;
  const hasPer100 = na.basis_unit !== "unknown" && hasAnyNutrient(p100);
  if (!hasPer100) return out;

  const servingGrams = parseServingSize(na.serving_size);
  const declaredServings = parseServingsPerContainer(String(na.servings_per_container ?? ""));
  const servings = na.servings_per_container ?? declaredServings;

  // 1. Porción pequeña con densidad alta
  if (
    servingGrams !== null &&
    ps.energy_kcal !== null &&
    p100.energy_kcal !== null &&
    ps.energy_kcal < p100.energy_kcal
  ) {
    const small = na.basis_unit === "ml" ? servingGrams <= 250 : servingGrams <= 40;
    const energyDense = na.basis_unit === "ml" ? p100.energy_kcal >= 50 : p100.energy_kcal >= 250;
    if (small && energyDense) {
      out.push({
        id: "small-serving",
        key: "nut.trapSmallServing",
        vars: {
          serving: na.serving_size ?? `${fmtNum(servingGrams, lang)} ${unit}`,
          perServing: fmtNum(ps.energy_kcal, lang, 0),
          per100: fmtNum(p100.energy_kcal, lang, 0),
          unit,
        },
      });
    }
  }

  // 2. Muchas porciones por envase
  if (servings !== null && servings >= 1.5 && ps.energy_kcal !== null && pc.energy_kcal !== null) {
    out.push({
      id: "many-servings",
      key: "nut.trapManyServings",
      vars: {
        ratio: fmtNum(servings, lang, 1),
        perContainer: fmtNum(pc.energy_kcal, lang, 0),
        perServing: fmtNum(ps.energy_kcal, lang, 0),
      },
    });
  }

  // 3. Azúcares por envase (≥25 g)
  const sugarContainer = pc.added_sugars_g ?? pc.total_sugars_g;
  if (sugarContainer !== null && sugarContainer >= 25) {
    out.push({
      id: "sugar-container",
      key: "nut.trapSugarContainer",
      vars: { sugar: fmtNum(sugarContainer, lang, 1) },
    });
  }

  // 4. Sodio por envase (≥600 mg)
  if (pc.sodium_mg !== null && pc.sodium_mg >= 600) {
    out.push({
      id: "sodium-container",
      key: "nut.trapSodiumContainer",
      vars: { sodium: fmtNum(pc.sodium_mg, lang, 0) },
    });
  }

  // 5. Sin tamaño de porción interpretable
  if (servingGrams === null && !hasAnyNutrient(ps)) {
    out.push({ id: "no-serving", key: "nut.trapNoServing", vars: {} });
  }

  return out;
}

/* ------------------------------------------------------------------ */
/*  Helpers de resultado                                               */
/* ------------------------------------------------------------------ */

export function resultTitle(r: ScanResult): string {
  const { brand, name, variant } = r.product_identity;
  const parts = [brand, name].filter((p): p is string => Boolean(p && p.trim()));
  const base = parts.length > 0 ? parts.join(" · ") : "—";
  return variant ? `${base} · ${variant}` : base;
}

export function breakdownHasRule(r: ScanResult, prefix: string): boolean {
  return r.deterministic_verdict.score_breakdown.some((b) => b.rule_id.startsWith(prefix));
}

export function provenanceLabelKey(via: ScanResult["product_identity"]["verified_via"]): DictKey {
  return `via.${via}` as DictKey;
}

export function basisLabelKey(basis: "g" | "ml" | "unknown"): DictKey {
  return basis === "g" ? "nut.basis.g" : basis === "ml" ? "nut.basis.ml" : "nut.basis.unknown";
}
