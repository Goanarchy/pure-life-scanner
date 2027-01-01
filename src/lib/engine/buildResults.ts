import {
  type GlobalIntelligence,
  type IngredientAudit,
  type IntelItem,
  type LabelRadiography,
  type ProductIdentity,
  type ScanResult,
  type ScanQuality,
  type VisualExtraction,
} from "@/lib/contracts/schemas";
import type { LexiconEntry, Locale } from "./lexicon";
import { LEXICON_VERSION } from "./lexicon";
import { extractECodes, matchLexicon, tidyRawName, type LexiconMatch } from "./normalize";
import { buildNutritionAnalysis, computeNutrition, type NutritionComputation } from "./nutrition";
import {
  evaluateScore,
  renderVerdict,
  type CompletenessParts,
  type EvaluatedIngredient,
  type RadarSignals,
  type ScoreEvaluation,
} from "./scoring";
import type { RadarCategory, RadarRunMeta, RawRadarItem } from "./radarTypes";

export interface BuildInputs {
  quality: ScanQuality;
  identity: ProductIdentity;
  radiography: LabelRadiography;
  nutritionExtraction: VisualExtraction["nutrition_label"];
  ingredientsRaw: string[];
  ingredientsListComplete: boolean;
  radarItems: RawRadarItem[];
  radarMeta: RadarRunMeta;
  // v2.0
  profileFlags?: import("@/lib/contracts/schemas").ProfileRuleFlags;
  contextOverride?: import("@/lib/contracts/schemas").ScanContextOverride;
}

export interface BuiltScan {
  es: ScanResult;
  en: ScanResult;
  evaluation: ScoreEvaluation;
  nutrition: NutritionComputation;
  radarSignals: RadarSignals;
  completeness: CompletenessParts;
}

export interface ResolvedIngredient {
  rawName: string;
  tidyName: string;
  normalizedText: string;
  eCodes: string[];
  entry: LexiconEntry | null;
  match: LexiconMatch;
}

export function resolveIngredients(ingredientsRaw: string[]): ResolvedIngredient[] {
  const out: ResolvedIngredient[] = [];
  for (const raw of ingredientsRaw) {
    const tidyName = tidyRawName(raw);
    if (!tidyName) continue;
    const match = matchLexicon(tidyName);
    out.push({
      rawName: raw,
      tidyName,
      normalizedText: match.normalizedText,
      eCodes: extractECodes(tidyName),
      entry: match.entry,
      match,
    });
  }
  return out;
}

function localizedIngredientAudit(resolved: ResolvedIngredient, lang: Locale): IngredientAudit {
  const entry = resolved.entry;
  if (!entry) {
    const note =
      lang === "es"
        ? "No clasificado en lexicon v" + LEXICON_VERSION + "; sin seÃ±al de riesgo verificada."
        : "Not classified in lexicon v" + LEXICON_VERSION + "; no verified risk signal.";
    return {
      raw_name: resolved.rawName,
      normalized_name: resolved.tidyName,
      rating: "neutral",
      nutritional_value_note: note,
      health_impact_note: note,
      regulatory_flags: [],
      deep_dive_detail:
        lang === "es"
          ? "Pure Life Scanner solo clasifica ingredientes presentes en su glosario versionado y con evidencia enlazada. Este ingrediente no estÃ¡ en el glosario, por lo que se deja como neutro y no se inventa una evaluaciÃ³n."
          : "Pure Life Scanner only classifies ingredients present in its versioned, evidence-linked lexicon. This ingredient is not in the lexicon, so it stays neutral and no assessment is invented.",
      lexicon_id: null,
      evidence: [],
    };
  }
  return {
    raw_name: resolved.rawName,
    normalized_name: entry.names[lang],
    rating: entry.rating,
    nutritional_value_note: entry.nutritional[lang],
    health_impact_note: entry.health[lang],
    regulatory_flags: entry.regulatory[lang],
    deep_dive_detail: entry.deepDive[lang],
    lexicon_id: entry.id,
    evidence: entry.evidence.map((e) => ({ name: e.name, url: e.url })),
  };
}

function hasRadiographyData(r: LabelRadiography): boolean {
  return (
    r.dates_and_lots.length > 0 ||
    r.regulatory_and_deposit_codes.length > 0 ||
    r.symbols_and_certifications.length > 0 ||
    r.warnings_and_storage.length > 0 ||
    r.manufacturer_info.raw_text !== null
  );
}

function localizedIntelItem(item: RawRadarItem, lang: Locale): IntelItem {
  const t = item.text[lang];
  return {
    title: t.title,
    summary: t.summary,
    sentiment: item.sentiment,
    date: item.date,
    source_name: item.sourceName,
    source_url: item.sourceUrl,
    deep_dive_detail: t.deepDive,
  };
}

function uniqueItems(items: RawRadarItem[]): RawRadarItem[] {
  const seen = new Set<string>();
  const out: RawRadarItem[] = [];
  for (const it of items) {
    const key = `${it.category}|${normalizeUrlKey(it.sourceUrl)}|${it.text.en.title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}

function normalizeUrlKey(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    for (const key of [...u.searchParams.keys()]) {
      if (key.toLowerCase().startsWith("utm_")) u.searchParams.delete(key);
    }
    const host = u.host.toLowerCase().replace(/^www\./, "");
    const path = u.pathname.replace(/\/+$/, "");
    const search = u.searchParams.toString();
    return `${host}${path}${search ? `?${search}` : ""}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

export function buildGlobalIntelligence(items: RawRadarItem[], meta: RadarRunMeta, lang: Locale): GlobalIntelligence {
  const clean = uniqueItems(items).filter((i) => /^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$/.test(i.date));
  const by = (...cats: RadarCategory[]) => clean.filter((i) => cats.includes(i.category)).map((i) => localizedIntelItem(i, lang));
  return {
    active_recalls: by("recall"),
    banned_or_restricted_countries: by("ban", "restriction"),
    lab_tests_and_studies: by("lab_test", "study"),
    recent_news: by("news", "lawsuit"),
    last_checked_at: meta.lastCheckedAt,
  };
}

export function buildCuratedRestrictions(resolved: ResolvedIngredient[]): RawRadarItem[] {
  const seen = new Set<string>();
  const items: RawRadarItem[] = [];
  for (const r of resolved) {
    const restriction = r.entry?.restriction;
    if (!restriction) continue;
    const key = `${restriction.title.en}|${restriction.sourceUrl}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      category: restriction.severity === "banned" ? "ban" : "restriction",
      sentiment: "negative",
      date: restriction.date,
      sourceName: restriction.sourceName,
      sourceUrl: restriction.sourceUrl,
      matchLevel: "not_applicable",
      curated: true,
      text: {
        es: { title: restriction.title.es, summary: restriction.summary.es, deepDive: restriction.deepDive.es },
        en: { title: restriction.title.en, summary: restriction.summary.en, deepDive: restriction.deepDive.en },
      },
    });
  }
  return items;
}

export function buildScan(input: BuildInputs): BuiltScan {
  const resolved = resolveIngredients(input.ingredientsRaw);
  const nutrition = computeNutrition(input.nutritionExtraction);

  // --- SeÃ±ales del Radar ---
  const radarItems = uniqueItems([...input.radarItems]);
  const recalls = radarItems.filter((i) => i.category === "recall");
  const recallConfirmed = recalls.some((i) => i.matchLevel === "confirmed");
  const possibleRecallCount = recalls.filter((i) => i.matchLevel !== "confirmed").length;
  const curatedRestricted = uniqueItems(radarItems.filter((i) => i.curated && (i.category === "ban" || i.category === "restriction")));
  const negativeStudyCount = radarItems.filter(
    (i) => (i.category === "lab_test" || i.category === "study") && i.sentiment === "negative",
  ).length;
  const positiveCount = radarItems.filter(
    (i) => (i.category === "lab_test" || i.category === "study" || i.category === "news") && i.sentiment === "positive",
  ).length;

  const radarSignals: RadarSignals = {
    recallConfirmed,
    possibleRecallCount,
    restrictedCount: curatedRestricted.length,
    negativeStudyCount,
    positiveCount,
  };

  // --- Completitud ---
  const completeness: CompletenessParts = {
    nutrition: nutrition.n,
    ingredients: resolved.length === 0 ? 0 : input.ingredientsListComplete ? 1 : 0.5,
    identity: input.identity.name !== null ? 1 : input.identity.brand !== null || input.identity.barcode !== null ? 0.5 : 0,
    label: hasRadiographyData(input.radiography) ? 1 : 0,
    radar: input.radarMeta.factor,
  };

  // --- Ingredientes evaluados para el motor ---
  const evalIngredients: EvaluatedIngredient[] = resolved.map((r) => {
    if (r.entry) {
      return {
        key: r.entry.id,
        rating: r.entry.rating,
        hazardKey: r.entry.hazardKey,
        names: r.entry.names,
        rawName: r.tidyName,
      };
    }
    return {
      key: `unclassified:${r.normalizedText}`,
      rating: "neutral",
      hazardKey: null,
      names: { es: r.tidyName, en: r.tidyName },
      rawName: r.tidyName,
    };
  });

  const evaluation = evaluateScore({
    per100: nutrition.hasPer100 ? nutrition.per_100_units : null,
    basisUnit: nutrition.basis_unit,
    ingredients: evalIngredients,
    radar: radarSignals,
    completeness,
    // v2.0
    profileFlags: input.profileFlags,
    contextOverride: input.contextOverride,
  });

  const makeResult = (lang: Locale): ScanResult => ({
    scan_quality: input.quality,
    product_identity: input.identity,
    label_radiography: input.radiography,
    nutrition_analysis: buildNutritionAnalysis(nutrition, lang),
    ingredients_audit: resolved.map((r) => localizedIngredientAudit(r, lang)),
    global_intelligence: buildGlobalIntelligence(input.radarItems, input.radarMeta, lang),
    deterministic_verdict: renderVerdict(evaluation, lang, completeness),
  });

  return {
    es: makeResult("es"),
    en: makeResult("en"),
    evaluation,
    nutrition,
    radarSignals,
    completeness,
  };
}

export function makeEmptyRadiography(): LabelRadiography {
  return {
    dates_and_lots: [],
    regulatory_and_deposit_codes: [],
    symbols_and_certifications: [],
    warnings_and_storage: [],
    manufacturer_info: {
      raw_text: null,
      name: null,
      address: null,
      country: null,
      phone: null,
      website: null,
      confidence: "low",
    },
    traceability: {
      lot_code: null,
      plant_code: null,
      pack_date: null,
      best_by_date: null,
      gtin_gs1: null,
    },
  };
}

export function makeEmptyIdentity(): ProductIdentity {
  return {
    brand: null,
    name: null,
    variant: null,
    category: null,
    barcode: null,
    net_content: null,
    image_url: null,
    verified_via: "none",
  };
}




