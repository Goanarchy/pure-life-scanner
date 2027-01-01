/**
 * Núcleo del motor de scoring (reglas v2.0) — sin dependencias circulares.
 * Esta función NO llama a evaluateScore público; solo implementa la lógica pura.
 */
import type {
  NutrientPanel,
  ScoreBreakdownItem,
} from "@/lib/contracts/schemas";
import type { Bi, Locale, Rating } from "./lexicon";
import { FIBER_BONUS, PROTEIN_BONUS, SATFAT_TIERS, SODIUM_TIERS, SUGAR_TIERS, pickBonusTier, pickPenaltyTier } from "./nutrition";

export const RULES_VERSION = "2.0.0";

export interface ProfileRuleFlags {
  allergenFlags: string[];
  strictSodium: boolean;
  strictAddedSugar: boolean;
  strictRefinedCarbs: boolean;
  strictCaffeine: boolean;
  strictArtificialSweeteners: boolean;
  strictSyntheticColors: boolean;
  goalPostWorkout: boolean;
  isChild: boolean;
  isSenior: boolean;
  isPregnant: boolean;
}

export interface EvaluatedIngredient {
  key: string;
  rating: Rating;
  hazardKey: string | null;
  names: Bi;
  rawName: string;
}

export interface RadarSignals {
  recallConfirmed: boolean;
  possibleRecallCount: number;
  restrictedCount: number;
  negativeStudyCount: number;
  positiveCount: number;
}

export interface CompletenessParts {
  nutrition: 0 | 0.5 | 1;
  ingredients: 0 | 0.5 | 1;
  identity: 0 | 0.5 | 1;
  label: 0 | 1;
  radar: 0 | 0.5 | 1;
}

export interface ScoreInput {
  per100: NutrientPanel | null;
  basisUnit: "g" | "ml" | "unknown";
  ingredients: EvaluatedIngredient[];
  radar: RadarSignals;
  completeness: CompletenessParts;
  // v2.0: solo para API pública, no usado en core
  profileFlags?: ProfileRuleFlags;
  contextOverride?: ScanContextOverride;
}

interface ScanContextOverride {
  targetUser: "self" | "child_0_3" | "child_4_12" | "teen_13_17" | "senior_65_plus" | "pregnant_person" | null;
  extraAllergens: string[];
  goalOverride: "post_workout" | "breakfast" | "snack" | "meal_replacement" | "hydration" | null;
  rawTranscript: string;
  extractedAt: string;
}

export type TriggerDimension = "nutrition" | "ingredient" | "radar" | "bonus" | "cap" | "override";
export type BonusGroup = "nutrition" | "ingredient" | "radar";

export interface AppliedRule {
  ruleId: string;
  label: Bi;
  dimension: TriggerDimension;
  points: number;
  evidence: Bi;
  hazardKey: string | null;
  bonusGroup?: BonusGroup;
}

export interface ScoreEvaluation {
  score: number | null;
  grade: import("@/lib/contracts/schemas").GradeLabel;
  completeness: number;
  isProvisional: boolean;
  insufficient: boolean;
  applied: AppliedRule[];
  harmfulDistinct: number;
  hasTransTrigger: boolean;
  recallConfirmed: boolean;
  baseScore: number | null;
  profileApplied: boolean;
  effectiveFlags?: ProfileRuleFlags;
  contextOverrideApplied: boolean;
}

const bi = (es: string, en: string): Bi => ({ es, en });
const clampInt = (n: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(n)));

function fmt(v: number): string {
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(2).replace(/\.?0+$/, "");
}

function sumPoints(list: AppliedRule[]): number {
  return list.reduce((acc, r) => acc + r.points, 0);
}

export function completenessScore(c: CompletenessParts): number {
  const raw = 0.35 * c.nutrition + 0.3 * c.ingredients + 0.15 * c.identity + 0.1 * c.label + 0.1 * c.radar;
  return Math.round(raw * 1000) / 1000;
}

export function gradeFromScore(score: number): import("@/lib/contracts/schemas").GradeLabel {
  if (score >= 85) return "Excelente";
  if (score >= 70) return "Bueno";
  if (score >= 50) return "Regular";
  if (score >= 30) return "Malo";
  return "Evitar";
}

/** Núcleo puro del scoring — sin perfil/contexto, solo reglas base v1.0 + v2.0 modifiers via effectiveFlags. */
export function evaluateScoreCore(
  input: ScoreInput,
  effectiveFlags: ProfileRuleFlags,
): {
  score: number | null;
  grade: import("@/lib/contracts/schemas").GradeLabel;
  completeness: number;
  isProvisional: boolean;
  insufficient: boolean;
  applied: import("./scoringCore").AppliedRule[];
  harmfulDistinct: number;
  hasTransTrigger: boolean;
  recallConfirmed: boolean;
} {
  const raw: import("./scoringCore").AppliedRule[] = [];
  const { per100, basisUnit, radar, completeness } = input;
  const unit = basisUnit === "ml" ? "ml" : "g";

  /* ----------------------------- Nutrición ----------------------------- */
  if (completeness.nutrition > 0 && per100 && basisUnit !== "unknown") {
    const hasAdded = per100.added_sugars_g !== null;
    const sugarValue = hasAdded ? per100.added_sugars_g : per100.total_sugars_g;
    const sugarTiers = basisUnit === "ml" ? SUGAR_TIERS.liquid : SUGAR_TIERS.solid;
    const sugarTier = pickPenaltyTier(sugarValue, sugarTiers);
    if (sugarTier && sugarValue !== null) {
      const basisEs = hasAdded ? "azúcares añadidos" : "azúcares totales (sin dato de añadidos)";
      const basisEn = hasAdded ? "added sugars" : "total sugars (added not declared)";
      raw.push({
        ruleId: `NUT_SUGAR_T${sugarTier.index + 1}@${RULES_VERSION}`,
        label: bi(hasAdded ? "Azúcares añadidos" : "Azúcares totales", hasAdded ? "Added sugars" : "Total sugars"),
        dimension: "nutrition",
        points: sugarTier.points,
        evidence: bi(
          `${fmt(sugarValue)} g/100 ${unit} de ${basisEs} (umbral ${fmt(sugarTier.above)} g).`,
          `${fmt(sugarValue)} g/100 ${unit} ${basisEn} (threshold ${fmt(sugarTier.above)} g).`,
        ),
        hazardKey: "added_sugar",
      });
    }

    const sodiumTier = pickPenaltyTier(per100.sodium_mg, SODIUM_TIERS);
    if (sodiumTier && per100.sodium_mg !== null) {
      raw.push({
        ruleId: `NUT_SODIUM_T${sodiumTier.index + 1}@${RULES_VERSION}`,
        label: bi("Sodio", "Sodium"),
        dimension: "nutrition",
        points: sodiumTier.points,
        evidence: bi(
          `${fmt(per100.sodium_mg)} mg de sodio por 100 ${unit} (umbral ${fmt(sodiumTier.above)} mg).`,
          `${fmt(per100.sodium_mg)} mg sodium per 100 ${unit} (threshold ${fmt(sodiumTier.above)} mg).`,
        ),
        hazardKey: "sodium",
      });
    }

    const satTier = pickPenaltyTier(per100.saturated_fat_g, SATFAT_TIERS);
    if (satTier && per100.saturated_fat_g !== null) {
      raw.push({
        ruleId: `NUT_SATFAT_T${satTier.index + 1}@${RULES_VERSION}`,
        label: bi("Grasa saturada", "Saturated fat"),
        dimension: "nutrition",
        points: satTier.points,
        evidence: bi(
          `${fmt(per100.saturated_fat_g)} g de grasa saturada por 100 ${unit} (umbral ${fmt(satTier.above)} g).`,
          `${fmt(per100.saturated_fat_g)} g saturated fat per 100 ${unit} (threshold ${fmt(satTier.above)} g).`,
        ),
        hazardKey: "saturated_fat",
      });
    }

    if (per100.trans_fat_g !== null && per100.trans_fat_g > 0) {
      raw.push({
        ruleId: `NUT_TRANS@${RULES_VERSION}`,
        label: bi("Grasas trans", "Trans fat"),
        dimension: "nutrition",
        points: -15,
        evidence: bi(
          `La etiqueta declara ${fmt(per100.trans_fat_g)} g de grasas trans por 100 ${unit}.`,
          `Label declares ${fmt(per100.trans_fat_g)} g trans fat per 100 ${unit}.`,
        ),
        hazardKey: "trans_fat",
      });
    }

    const fiberTier = pickBonusTier(per100.dietary_fiber_g, FIBER_BONUS);
    if (fiberTier && per100.dietary_fiber_g !== null) {
      raw.push({
        ruleId: `BON_FIBER@${RULES_VERSION}`,
        label: bi("Fibra", "Fiber"),
        dimension: "bonus",
        points: fiberTier.points,
        evidence: bi(
          `${fmt(per100.dietary_fiber_g)} g de fibra por 100 ${unit} (≥${fiberTier.above} g).`,
          `${fmt(per100.dietary_fiber_g)} g fiber per 100 ${unit} (≥${fiberTier.above} g).`,
        ),
        hazardKey: null,
        bonusGroup: "nutrition",
      });
    }

    const proteinTier = pickBonusTier(per100.protein_g, PROTEIN_BONUS);
    if (proteinTier && per100.protein_g !== null) {
      raw.push({
        ruleId: `BON_PROTEIN@${RULES_VERSION}`,
        label: bi("Proteína", "Protein"),
        dimension: "bonus",
        points: proteinTier.points,
        evidence: bi(
          `${fmt(per100.protein_g)} g de proteína por 100 ${unit} (≥${proteinTier.above} g).`,
          `${fmt(per100.protein_g)} g protein per 100 ${unit} (≥${proteinTier.above} g).`,
        ),
        hazardKey: null,
        bonusGroup: "nutrition",
      });
    }
  }

  /* ---------------------------- Ingredientes --------------------------- */
  const distinct = new Map<string, EvaluatedIngredient>();
  for (const ing of input.ingredients) {
    if (!distinct.has(ing.key)) distinct.set(ing.key, ing);
  }
  let harmfulDistinct = 0;
  const seenHazardCount = new Map<string, number>();

  for (const ing of distinct.values()) {
    const nameEs = ing.names.es;
    const nameEn = ing.names.en;
    if (ing.rating === "beneficial") {
      raw.push({
        ruleId: `ING_BENEFICIAL:${ing.key}@${RULES_VERSION}`,
        label: bi("Ingrediente beneficioso", "Beneficial ingredient"),
        dimension: "bonus",
        points: 1,
        evidence: bi(`${nameEs} (${ing.rawName}).`, `${nameEn} (${ing.rawName}).`),
        hazardKey: null,
        bonusGroup: "ingredient",
      });
    } else if (ing.rating === "caution") {
      raw.push({
        ruleId: `ING_CAUTION:${ing.key}@${RULES_VERSION}`,
        label: bi("Ingrediente en precaución", "Caution ingredient"),
        dimension: "ingredient",
        points: -2,
        evidence: bi(`${nameEs} (${ing.rawName}): composición opaca o a vigilar.`, `${nameEn} (${ing.rawName}): opaque or watch-list ingredient.`),
        hazardKey: ing.hazardKey ?? `ing_caution:${ing.key}`,
      });
    } else if (ing.rating === "harmful") {
      harmfulDistinct += 1;
      raw.push({
        ruleId: `ING_HARMFUL:${ing.key}@${RULES_VERSION}`,
        label: bi("Ingrediente en alerta roja", "Red-flag ingredient"),
        dimension: "ingredient",
        points: -6,
        evidence: bi(`${nameEs} (${ing.rawName}).`, `${nameEn} (${ing.rawName}).`),
        hazardKey: ing.hazardKey ?? `ing_harmful:${ing.key}`,
      });
      if (ing.hazardKey) seenHazardCount.set(ing.hazardKey, (seenHazardCount.get(ing.hazardKey) ?? 0) + 1);
    }
  }
  void seenHazardCount;

  /* -------------------------------- Radar ------------------------------ */
  for (let i = 0; i < Math.min(radar.possibleRecallCount, 4); i++) {
    raw.push({
      ruleId: `RAD_RECALL_POSSIBLE_${i + 1}@${RULES_VERSION}`,
      label: bi("Recall activo posible", "Possible active recall"),
      dimension: "radar",
      points: -10,
      evidence: bi(
        "El producto coincide con un retiro del mercado, pero el lote no está confirmado. Verifica el código de lote.",
        "The product matches a market recall, but the lot is not confirmed. Verify the lot code.",
      ),
      hazardKey: `radar_recall_possible_${i + 1}`,
    });
  }
  for (let i = 0; i < Math.min(radar.restrictedCount, 4); i++) {
    raw.push({
      ruleId: `RAD_BAN_${i + 1}@${RULES_VERSION}`,
      label: bi("Ingrediente prohibido o restringido", "Banned or restricted ingredient"),
      dimension: "radar",
      points: -8,
      evidence: bi(
        "Un ingrediente presente tiene una prohibición o restricción regulatoria verificada en el Radar.",
        "An ingredient present has a verified regulatory ban or restriction in the Radar.",
      ),
      hazardKey: `radar_restriction_${i + 1}`,
    });
  }
  for (let i = 0; i < Math.min(radar.negativeStudyCount, 2); i++) {
    raw.push({
      ruleId: `RAD_NEGATIVE_${i + 1}@${RULES_VERSION}`,
      label: bi("Estudio o análisis negativo", "Negative study or test"),
      dimension: "radar",
      points: -3,
      evidence: bi("Hallazgo negativo verificado con fuente y fecha en el Radar.", "Verified negative finding with source and date in the Radar."),
      hazardKey: `radar_negative_${i + 1}`,
    });
  }
  for (let i = 0; i < Math.min(radar.positiveCount, 2); i++) {
    raw.push({
      ruleId: `BON_RADAR_POSITIVE_${i + 1}@${RULES_VERSION}`,
      label: bi("Evidencia positiva verificada", "Verified positive evidence"),
      dimension: "bonus",
      points: 2,
      evidence: bi("Noticia o estudio positivo verificado con fuente y fecha.", "Verified positive news or study with source and date."),
      hazardKey: null,
      bonusGroup: "radar",
    });
  }

  /* --------------------- v2.0: Modificadores de perfil/contexto --------------------- */

  const ALLERGEN_SYNONYMS: Record<string, string[]> = {
    gluten: ["gluten", "wheat", "trigo", "barley", "cebada", "rye", "centeno", "spelt", "espelta", "malt", "malta", "semolina", "semola"],
    peanuts: ["peanut", "peanuts", "cacahuete", "cacahuetes", "mani", "maní", "arachis"],
    cacahuetes: ["peanut", "peanuts", "cacahuete", "cacahuetes", "mani", "maní", "arachis"],
    mani: ["peanut", "peanuts", "cacahuete", "cacahuetes", "mani", "maní", "arachis"],
    milk: ["milk", "leche", "dairy", "lacteo", "lacteos", "whey", "suero de leche", "casein", "caseina", "lactose", "lactosa"],
    lactosa: ["milk", "leche", "dairy", "lacteo", "lacteos", "whey", "suero de leche", "casein", "caseina", "lactose", "lactosa"],
    soy: ["soy", "soya", "soja", "soybean", "lecithin", "lecitina de soja", "tofu"],
    soja: ["soy", "soya", "soja", "soybean", "lecithin", "lecitina de soja", "tofu"],
    eggs: ["egg", "eggs", "huevo", "huevos", "albumin", "albumina"],
    huevo: ["egg", "eggs", "huevo", "huevos", "albumin", "albumina"],
    tree_nuts: ["almond", "almendra", "walnut", "nuez", "cashew", "anacardo", "hazelnut", "avellana", "pecan", "pistachio", "pistacho", "macadamia"],
    "frutos secos": ["almond", "almendra", "walnut", "nuez", "cashew", "anacardo", "hazelnut", "avellana", "pecan", "pistachio", "pistacho", "macadamia"],
    shellfish: ["shellfish", "shrimp", "camaron", "langostino", "crab", "cangrejo", "lobster", "langosta", "marisco", "crustacean"],
    fish: ["fish", "pescado", "salmon", "tuna", "atun", "cod", "bacalao", "anchovy", "anchoa"],
    sesame: ["sesame", "sesamo", "ajonjoli", "tahini"],
  };

  const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matchesTerm = (text: string, term: string) => {
    const clean = term.trim().toLowerCase();
    if (!clean) return false;
    return new RegExp(`(?:^|[^a-z0-9áéíóúüñ])${escapeRe(clean)}(?:$|[^a-z0-9áéíóúüñ])`, "i").test(text);
  };

  // OVERRIDE_ALLERGEN: solo se activa cuando el alérgeno está realmente presente en ingredientes.
  const matchedAllergens: string[] = [];
  for (const allergen of effectiveFlags.allergenFlags) {
    const allergenLower = allergen.trim().toLowerCase();
    if (!allergenLower) continue;
    const terms = ALLERGEN_SYNONYMS[allergenLower] ?? [allergenLower];
    const ingMatch = input.ingredients.find((ing) => {
      const hay = `${ing.hazardKey ?? ""} ${ing.rawName} ${ing.names.es} ${ing.names.en}`;
      return terms.some((t) => matchesTerm(hay, t));
    });
    if (ingMatch) matchedAllergens.push(allergen);
  }

  // NUT_SODIUM_STRICT: hipertensión → mismo hazardKey que sodio base para que gane el tier más estricto (sin doble penalización).
  if (effectiveFlags.strictSodium && per100 && per100.sodium_mg !== null && per100.sodium_mg > 200) {
    const tier = per100.sodium_mg > 600 ? 3 : per100.sodium_mg > 400 ? 2 : 1;
    const points = tier === 3 ? -12 : tier === 2 ? -8 : -4;
    raw.push({
      ruleId: `NUT_SODIUM_STRICT_T${tier}@${RULES_VERSION}`,
      label: bi("Sodio (umbral estricto por hipertensión)", "Sodium (strict threshold for hypertension)"),
      dimension: "nutrition",
      points,
      evidence: bi(
        `${fmt(per100.sodium_mg)} mg de sodio por 100 ${unit} (umbral estricto 200 mg por hipertensión).`,
        `${fmt(per100.sodium_mg)} mg sodium per 100 ${unit} (strict threshold 200 mg for hypertension).`
      ),
      hazardKey: "sodium",
    });
  }

  // NUT_ADDED_SUGAR_STRICT: diabetes → mismo hazardKey que azúcar base para que gane el tier más estricto (sin doble penalización).
  if (effectiveFlags.strictAddedSugar && per100) {
    const hasAdded = per100.added_sugars_g !== null;
    const sugarValue = hasAdded ? per100.added_sugars_g : per100.total_sugars_g;
    if (sugarValue !== null && sugarValue > 2.5) {
      const tier = sugarValue > 10 ? 3 : sugarValue > 5 ? 2 : 1;
      const points = tier === 3 ? -10 : tier === 2 ? -6 : -3;
      raw.push({
        ruleId: `NUT_ADDED_SUGAR_STRICT_T${tier}@${RULES_VERSION}`,
        label: bi("Azúcares añadidos (umbral estricto por control glucémico)", "Added sugars (strict threshold for glycemic control)"),
        dimension: "nutrition",
        points,
        evidence: bi(
          `${fmt(sugarValue)} g/100 ${unit} de ${hasAdded ? "azúcares añadidos" : "azúcares totales"} (umbral estricto 2.5 g por diabetes).`,
          `${fmt(sugarValue)} g/100 ${unit} ${hasAdded ? "added sugars" : "total sugars"} (strict threshold 2.5 g for diabetes).`
        ),
        hazardKey: "added_sugar",
      });
    }
  }

  // NUT_REFINED_CARBS_STRICT: diabetes → carbohidratos refinados sin fibra
  if (effectiveFlags.strictRefinedCarbs && per100 && per100.total_carbohydrate_g !== null && per100.total_carbohydrate_g > 15 && (per100.dietary_fiber_g ?? 0) < 3) {
    raw.push({
      ruleId: `NUT_REFINED_CARBS_STRICT@${RULES_VERSION}`,
      label: bi("Carbohidratos refinados sin fibra (control glucémico)", "Refined carbs without fiber (glycemic control)"),
      dimension: "nutrition",
      points: -5,
      evidence: bi(
        `${fmt(per100.total_carbohydrate_g)} g carbohidratos / ${fmt(per100.dietary_fiber_g ?? 0)} g fibra por 100 ${unit} (umbral estricto por diabetes).`,
        `${fmt(per100.total_carbohydrate_g)} g carbs / ${fmt(per100.dietary_fiber_g ?? 0)} g fiber per 100 ${unit} (strict threshold for diabetes).`
      ),
      hazardKey: "refined_carbs_strict",
    });
  }

  // ING_CAFFEINE_CHILD: niños/embarazo → cafeína
  if (effectiveFlags.strictCaffeine) {
    const caffeineIng = input.ingredients.find((ing) => ing.hazardKey?.toLowerCase().includes("caffeine"));
    if (caffeineIng) {
      raw.push({
        ruleId: `ING_CAFFEINE_CHILD@${RULES_VERSION}`,
        label: bi("Cafeína (desaconsejada para niños/embarazo)", "Caffeine (not recommended for children/pregnancy)"),
        dimension: "ingredient",
        points: -15,
        evidence: bi(
          `Cafeína desaconsejada para ${effectiveFlags.isPregnant ? "embarazo" : "niños"}.`,
          `Caffeine not recommended for ${effectiveFlags.isPregnant ? "pregnancy" : "children"}.`
        ),
        hazardKey: "caffeine_child",
      });
    }
  }

  // ING_SWEETENER_CHILD: niños → edulcorantes artificiales
  if (effectiveFlags.strictArtificialSweeteners) {
    const sweetenerKeys = ["aspartame", "sucralose", "acesulfame_k", "saccharin"];
    for (const ing of input.ingredients) {
      if (sweetenerKeys.some((k) => ing.hazardKey?.toLowerCase().includes(k) || ing.rawName.toLowerCase().includes(k))) {
        raw.push({
          ruleId: `ING_SWEETENER_CHILD:${ing.key}@${RULES_VERSION}`,
          label: bi("Edulcorante artificial (desaconsejado para niños)", "Artificial sweetener (not recommended for children)"),
          dimension: "ingredient",
          points: -6,
          evidence: bi(
            `Edulcorante artificial desaconsejado para niños.`,
            `Artificial sweetener not recommended for children.`
          ),
          hazardKey: "sweetener_child",
        });
      }
    }
  }

  // ING_SYNTHETIC_COLOR_CHILD: niños → colorantes sintéticos UE
  if (effectiveFlags.strictSyntheticColors) {
    const colorKeys = ["e102", "e104", "e110", "e122", "e124", "e129"];
    for (const ing of input.ingredients) {
      if (colorKeys.some((k) => ing.hazardKey?.toLowerCase().includes(k) || ing.rawName.toLowerCase().includes(k))) {
        raw.push({
          ruleId: `ING_SYNTHETIC_COLOR_CHILD:${ing.key}@${RULES_VERSION}`,
          label: bi("Colorante sintético UE (desaconsejado para niños)", "EU synthetic colour (not recommended for children)"),
          dimension: "ingredient",
          points: -6,
          evidence: bi(
            `Colorante sintético con advertencia UE desaconsejado para niños.`,
            `EU-warning synthetic colour not recommended for children.`
          ),
          hazardKey: "color_child",
        });
      }
    }
  }

  // BON_POST_WORKOUT: meta post-entreno → proteína + carbohidratos
  if (effectiveFlags.goalPostWorkout && per100 && per100.protein_g !== null && per100.protein_g >= 10 && per100.total_carbohydrate_g !== null && per100.total_carbohydrate_g >= 20) {
    raw.push({
      ruleId: `BON_POST_WORKOUT@${RULES_VERSION}`,
      label: bi("Proteína + carbohidratos (recuperación post-entreno)", "Protein + carbs (post-workout recovery)"),
      dimension: "bonus",
      points: 3,
      evidence: bi(
        `${fmt(per100.protein_g)} g proteína + ${fmt(per100.total_carbohydrate_g)} g carbohidratos por 100 ${unit} (ideal post-entreno).`,
        `${fmt(per100.protein_g)} g protein + ${fmt(per100.total_carbohydrate_g)} g carbs per 100 ${unit} (ideal for post-workout).`
      ),
      hazardKey: null,
      bonusGroup: "nutrition",
    });
  }

  /* --------------------- Dedupe por hazard_key + topes ------------------ */
  const penaltyByHazard = new Map<string, import("./scoringCore").AppliedRule>();
  const bonuses: import("./scoringCore").AppliedRule[] = [];
  raw.forEach((rule, index) => {
    if (rule.points > 0) {
      bonuses.push({ ...rule });
      return;
    }
    const key = rule.hazardKey ?? `__nohazard_${index}`;
    const prev = penaltyByHazard.get(key);
    if (!prev || Math.abs(rule.points) > Math.abs(prev.points)) {
      penaltyByHazard.set(key, { ...rule });
    }
  });

  const applied: import("./scoringCore").AppliedRule[] = [];
  const sumByDimension = (dim: "nutrition" | "ingredient" | "radar") =>
    [...penaltyByHazard.values()].filter((r) => r.dimension === dim).reduce((a, r) => a + r.points, 0);

  const applyCap = (
    dim: "nutrition" | "ingredient" | "radar",
    cap: number,
    capLabel: Bi,
  ) => {
    const dimRules = [...penaltyByHazard.values()].filter((r) => r.dimension === dim);
    applied.push(...dimRules);
    const sum = dimRules.reduce((a, r) => a + r.points, 0);
    if (sum < cap) {
      applied.push({
        ruleId: `CAP_${dim.toUpperCase()}@${RULES_VERSION}`,
        label: capLabel,
        dimension: "cap",
        points: cap - sum,
        evidence: bi(
          `La suma de penalizaciones de ${dim === "nutrition" ? "nutrición" : dim === "ingredient" ? "ingredientes" : "Radar"} se limita a ${cap}.`,
          `Sum of ${dim === "nutrition" ? "nutrition" : dim === "ingredient" ? "ingredient" : "Radar"} penalties is capped at ${cap}.`,
        ),
        hazardKey: null,
      });
    }
  };

  applyCap("nutrition", -50, bi("Tope de penalización nutricional", "Nutrition penalty cap"));
  applyCap("ingredient", -30, bi("Tope de penalización por ingredientes", "Ingredient penalty cap"));
  applyCap("radar", -20, bi("Tope de penalización del Radar", "Radar penalty cap"));

  let keptBonuses = bonuses;
  const ingredientBonuses = keptBonuses.filter((b) => b.bonusGroup === "ingredient");
  if (ingredientBonuses.length > 5) {
    let seen = 0;
    keptBonuses = keptBonuses.filter((b) => b.bonusGroup !== "ingredient" || ++seen <= 5);
  }
  const radarBonuses = keptBonuses.filter((b) => b.bonusGroup === "radar");
  if (radarBonuses.length > 2) {
    let seen = 0;
    keptBonuses = keptBonuses.filter((b) => b.bonusGroup !== "radar" || ++seen <= 2);
  }

  let bonusTotal = sumPoints(keptBonuses);
  if (bonusTotal > 10) {
    let excess = bonusTotal - 10;
    const order: BonusGroup[] = ["radar", "ingredient", "nutrition"];
    keptBonuses = keptBonuses.map((b) => ({ ...b }));
    for (const group of order) {
      for (let i = keptBonuses.length - 1; i >= 0 && excess > 0; i--) {
        const b = keptBonuses[i];
        if (b.bonusGroup !== group) continue;
        const cut = Math.min(b.points, excess);
        b.points -= cut;
        excess -= cut;
      }
      if (excess <= 0) break;
    }
    keptBonuses = keptBonuses.filter((b) => b.points > 0);
    bonusTotal = sumPoints(keptBonuses);
  }
  applied.push(...keptBonuses);

  /* --------------------------- Score + hard caps ------------------------ */
  const penaltyTotal = applied.filter((r) => r.dimension !== "bonus").reduce((a, r) => a + r.points, 0);
  let score = clampInt(100 + penaltyTotal + bonusTotal, 0, 100);

  const hasTransTrigger =
    applied.some((r) => r.hazardKey === "trans_fat") ||
    (per100 !== null && (per100.trans_fat_g ?? 0) > 0);

  const pushHardCap = (cap: number, ruleId: string, label: Bi, evidence: Bi, dimension: "cap" | "override") => {
    if (score > cap) {
      const delta = cap - score;
      applied.push({ ruleId: `${ruleId}@${RULES_VERSION}`, label, dimension, points: delta, evidence, hazardKey: null });
      score = cap;
    }
  };

  if (hasTransTrigger) {
    pushHardCap(
      45,
      "CAP_TRANS",
      bi("Tope por grasas trans / PHO", "Trans fat / PHO cap"),
      bi("Presencia de grasas trans o aceites parcialmente hidrogenados: el score no puede superar 45.", "Trans fat or partially hydrogenated oils present: score cannot exceed 45."),
      "cap",
    );
  }
  if (harmfulDistinct >= 2) {
    pushHardCap(
      49,
      "CAP_HARMFUL_MULTI",
      bi("Tope por múltiples ingredientes en alerta roja", "Multiple red-flag ingredients cap"),
      bi("Dos o más ingredientes en alerta roja: el score no puede superar 49.", "Two or more red-flag ingredients: score cannot exceed 49."),
      "cap",
    );
  }
  if (radar.recallConfirmed) {
    pushHardCap(
      15,
      "OVERRIDE_RECALL",
      bi("Retiro activo confirmado", "Confirmed active recall"),
      bi("El producto coincide con un retiro activo verificado: el veredicto queda anulado por seguridad.", "The product matches a verified active recall: the verdict is overridden for safety."),
      "override",
    );
  }
  if (matchedAllergens.length > 0) {
    const list = matchedAllergens.join(", ");
    pushHardCap(
      0,
      `OVERRIDE_ALLERGEN:${matchedAllergens[0].toLowerCase()}`,
      bi(`Alérgeno detectado: ${list}`, `Allergen detected: ${list}`),
      bi(
        `Contiene ${list}, declarado en tu perfil de alergias: riesgo crítico.`,
        `Contains ${list}, listed in your allergy profile: critical risk.`,
      ),
      "override",
    );
  }

  score = clampInt(score, 0, 100);

  /* ----------------------------- Completitud ---------------------------- */
  const completenessValue = completenessScore(completeness);
  const insufficient = completeness.nutrition === 0 || completeness.ingredients === 0 || completenessValue < 0.6;
  const isProvisional = insufficient || completenessValue < 0.8;

  let finalScore: number | null = score;
  let grade: import("@/lib/contracts/schemas").GradeLabel;
  if (insufficient) {
    finalScore = null;
    grade = radar.recallConfirmed ? "Retiro activo" : "Datos insuficientes";
  } else if (radar.recallConfirmed) {
    grade = "Retiro activo";
  } else {
    grade = gradeFromScore(score);
  }

  return {
    score: finalScore,
    grade,
    completeness: completenessValue,
    isProvisional,
    insufficient,
    applied: insufficient ? [] : applied,
    harmfulDistinct,
    hasTransTrigger,
    recallConfirmed: radar.recallConfirmed,
  };
}