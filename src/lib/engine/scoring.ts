/**
 * Motor determinista — rules@2.0
 * Base 100. El LLM no participa. Mismas entradas + misma versión => mismo score.
 * v2.0 añade modificadores de perfil de salud y contexto de voz (deterministas, auditables).
 * Toda la lógica y los topes están espejados en docs/00-arquitectura-pure-life-scanner.md §4.
 */
import type {
  DeterministicVerdict,
  GradeLabel,
  NutrientPanel,
  ScoreBreakdownItem,
  ProfileRuleFlags,
  ScanContextOverride,
} from "@/lib/contracts/schemas";
import type { Bi, Locale, Rating } from "./lexicon";
import {
  completenessScore,
  evaluateScoreCore,
  gradeFromScore,
  RULES_VERSION,
} from "./scoringCore";
import type {
  AppliedRule as CoreAppliedRule,
  CompletenessParts as CoreCompletenessParts,
  EvaluatedIngredient as CoreEvaluatedIngredient,
  RadarSignals as CoreRadarSignals,
  ScoreEvaluation as CoreScoreEvaluation,
  ScoreInput as CoreScoreInput,
  ProfileRuleFlags as CoreProfileRuleFlags,
} from "./scoringCore";

export { completenessScore, gradeFromScore, RULES_VERSION } from "./scoringCore";

// Re-export types from scoringCore for consumers
export type EvaluatedIngredient = CoreEvaluatedIngredient;
export type RadarSignals = CoreRadarSignals;
export type CompletenessParts = CoreCompletenessParts;
export type ScoreInput = CoreScoreInput;
export type TriggerDimension = "nutrition" | "ingredient" | "radar" | "bonus" | "cap" | "override";
export type BonusGroup = "nutrition" | "ingredient" | "radar";
export type AppliedRule = CoreAppliedRule;
export type ScoreEvaluation = CoreScoreEvaluation;

const bi = (es: string, en: string): Bi => ({ es, en });

/** API pública: calcula score con perfil/contexto opcional y devuelve baseScore para UI. */
export function evaluateScore(input: ScoreInput): ScoreEvaluation {
  // v2.0: Determinar flags efectivos (perfil + override de contexto)
  const effectiveFlags: ProfileRuleFlags = {
    allergenFlags: [...new Set([
      ...(input.profileFlags?.allergenFlags ?? []),
      ...(input.contextOverride?.extraAllergens ?? []),
    ])],
    strictSodium: input.profileFlags?.strictSodium ?? false,
    strictAddedSugar: input.profileFlags?.strictAddedSugar ?? false,
    strictRefinedCarbs: input.profileFlags?.strictRefinedCarbs ?? false,
    strictCaffeine: input.profileFlags?.strictCaffeine ?? false,
    strictArtificialSweeteners: input.profileFlags?.strictArtificialSweeteners ?? false,
    strictSyntheticColors: input.profileFlags?.strictSyntheticColors ?? false,
    goalPostWorkout: input.profileFlags?.goalPostWorkout ?? input.contextOverride?.goalOverride === "post_workout",
    isChild: input.profileFlags?.isChild ?? (input.contextOverride?.targetUser === "child_0_3" || input.contextOverride?.targetUser === "child_4_12"),
    isSenior: input.profileFlags?.isSenior ?? input.contextOverride?.targetUser === "senior_65_plus",
    isPregnant: input.profileFlags?.isPregnant ?? input.contextOverride?.targetUser === "pregnant_person",
  };

  const profileApplied = Boolean(input.profileFlags && Object.values(input.profileFlags).some((v) => Array.isArray(v) ? v.length > 0 : v));
  const contextOverrideApplied = Boolean(input.contextOverride);

  // Calcular score con perfil/contexto
  const coreResult = evaluateScoreCore(input, effectiveFlags);

  // Calcular baseScore (sin perfil/contexto) para UI
  const baseFlags: ProfileRuleFlags = {
    allergenFlags: [],
    strictSodium: false,
    strictAddedSugar: false,
    strictRefinedCarbs: false,
    strictCaffeine: false,
    strictArtificialSweeteners: false,
    strictSyntheticColors: false,
    goalPostWorkout: false,
    isChild: false,
    isSenior: false,
    isPregnant: false,
  };
  const baseResult = evaluateScoreCore(input, baseFlags);
  const baseScore = baseResult.score;

  return {
    score: coreResult.score,
    grade: coreResult.grade,
    completeness: coreResult.completeness,
    isProvisional: coreResult.isProvisional,
    insufficient: coreResult.insufficient,
    applied: coreResult.applied,
    harmfulDistinct: coreResult.harmfulDistinct,
    hasTransTrigger: coreResult.hasTransTrigger,
    recallConfirmed: coreResult.recallConfirmed,
    baseScore,
    profileApplied: true,
    contextOverrideApplied,
  };
}
 
/** Check rápido de score (para tests y depuración). */
export function scoreOnly(input: ScoreInput): number | null {
  return evaluateScore(input).score;
}

/* ---------------------------------------------------------------------- */
/*  Render localizado del veredicto (a partir de la evaluación)            */
/* ---------------------------------------------------------------------- */

export function renderVerdict(evaluation: ScoreEvaluation, lang: Locale, completeness: CompletenessParts): DeterministicVerdict {
  const es = lang === "es";
  const ruleIds = evaluation.applied.map((r) => r.ruleId);
  const has = (prefix: string) => ruleIds.some((id) => id.startsWith(prefix));

  const headline = (() => {
    if (evaluation.grade === "Retiro activo") {
      return es
        ? "Retiro activo: este producto coincide con una alerta oficial verificada."
        : "Active recall: this product matches a verified official alert.";
    }
    if (evaluation.grade === "Datos insuficientes" || evaluation.score === null) {
      return es
        ? "Faltan datos legibles para un veredicto fiable. Escanea la parte que falta."
        : "Not enough legible data for a reliable verdict. Scan the missing part.";
    }
    if (evaluation.grade === "Excelente") {
      return es ? "Una elección sólida según lo que muestra la etiqueta." : "A solid choice based on what the label shows.";
    }
    if (evaluation.grade === "Bueno") {
      return es ? "Buen equilibrio, con detalles que conviene moderar." : "A good balance, with details worth keeping in check.";
    }
    if (evaluation.grade === "Regular") {
      return es ? "Aceptable, pero con puntos claros que conviene moderar." : "Acceptable, but with clear points to moderate.";
    }
    if (evaluation.grade === "Malo") {
      return es ? "Varios ingredientes o nutrientes juegan en contra." : "Several ingredients or nutrients work against it.";
    }
    return es ? "Mejor evitarlo y buscar una alternativa más simple." : "Better to skip it and look for a simpler alternative.";
  })();

  const pros: string[] = [];
  const cons: string[] = [];

  if (evaluation.insufficient) {
    if (completeness.nutrition === 0) {
      cons.push(es ? "No se pudo leer una tabla nutricional normalizable (porción y base en g/ml)." : "No normalisable nutrition panel could be read (serving and g/ml basis).");
    }
    if (completeness.ingredients === 0) {
      cons.push(es ? "No se pudo leer la lista de ingredientes." : "The ingredient list could not be read.");
    }
    if (completeness.nutrition > 0 || completeness.ingredients > 0) {
      cons.push(es ? "La etiqueta está incompleta o ilegible en partes clave." : "The label is incomplete or illegible in key areas.");
    }
    if (evaluation.recallConfirmed) {
      cons.unshift(es ? "Coincide con un retiro activo verificado. Verifica el lote y no lo consumas si coincide." : "Matches a verified active recall. Check the lot and do not consume if it matches.");
    }
  } else {
    for (const rule of evaluation.applied) {
      if (rule.dimension === "bonus" && rule.points > 0) pros.push(rule.evidence[lang]);
    }
    if (evaluation.harmfulDistinct === 0) {
      pros.unshift(es ? "Sin ingredientes en alerta roja en el glosario evaluado." : "No red-flag ingredients under the assessed lexicon.");
    }
    const consRanked = evaluation.applied
      .filter((r) => r.points < 0)
      .sort((a, b) => a.points - b.points)
      .map((r) => r.evidence[lang]);
    cons.length = 0;
    for (const c of consRanked) if (!cons.includes(c)) cons.push(c);
    if (evaluation.isProvisional) {
      cons.push(es ? "Veredicto provisional: falta algo de información en la etiqueta o en el Radar." : "Provisional verdict: some label or Radar information is missing.");
    }
  }

  const uniquePros = [...new Set(pros)].slice(0, 4);
  const uniqueCons = [...new Set(cons)].slice(0, 5);

  /* ------------------------- Mejor alternativa ------------------------- */
  const tips: string[] = [];
  if (evaluation.grade === "Retiro activo") {
    tips.push(es ? "Verifica el lote con el fabricante o el aviso oficial; si coincide, no lo consumas y consulta al punto de venta." : "Check the lot against the maker or official notice; if it matches, do not consume it and contact the retailer.");
  } else if (evaluation.score === null) {
    const missing: string[] = [];
    if (completeness.nutrition === 0) missing.push(es ? "la tabla nutricional (con tamaño de porción)" : "the nutrition panel (with serving size)");
    if (completeness.ingredients === 0) missing.push(es ? "la lista de ingredientes" : "the ingredient list");
    tips.push(
      missing.length > 0
        ? es
          ? `Toma una foto nítida de ${missing.join(" y ")} para completar el análisis.`
          : `Take a sharp photo of ${missing.join(" and ")} to complete the analysis.`
        : es
          ? "Toma una foto más nítida de la etiqueta completa para completar el análisis."
          : "Take a sharper photo of the full label to complete the analysis.",
    );
  } else if (evaluation.score >= 85) {
    tips.push(es ? "Mantén esta elección. Si buscas variedad, prefiere versiones con menos azúcares añadidos y listas de ingredientes reconocibles." : "Keep this choice. For variety, prefer versions with less added sugar and recognisable ingredient lists.");
  } else {
    if (has("NUT_SUGAR")) tips.push(es ? "busca una opción con ≤5 g de azúcares por 100 g (≤2.5 g en bebidas)" : "look for ≤5 g sugars per 100 g (≤2.5 g in drinks)");
    if (has("NUT_SODIUM")) tips.push(es ? "comparar con una versión de ≤300 mg de sodio por 100 g" : "compare with a version at ≤300 mg sodium per 100 g");
    if (has("NUT_SATFAT")) tips.push(es ? "una opción con ≤3 g de grasa saturada por 100 g" : "an option with ≤3 g saturated fat per 100 g");
    if (has("NUT_TRANS") || has("ING_HARMFUL:pho")) tips.push(es ? "evitar los aceites parcialmente hidrogenados por completo" : "avoid partially hydrogenated oils altogether");
    if (has("ING_HARMFUL")) tips.push(es ? "una alternativa sin colorantes, nitritos ni conservantes en alerta roja" : "an alternative without red-flag colours, nitrites or preservatives");
    if (has("ING_CAUTION") && tips.length < 2) tips.push(es ? "listas de ingredientes más cortas y concretas (sin «sabores naturales» genéricos)" : "shorter, specific ingredient lists (no generic 'natural flavours')");
    if (has("RAD_BAN") && tips.length < 2) tips.push(es ? "una versión sin el ingrediente restringido en el Radar" : "a version without the ingredient restricted in the Radar");
    if (has("RAD_RECALL_POSSIBLE") && tips.length < 2) tips.push(es ? "confirmar el lote con el fabricante antes de consumirlo" : "confirm the lot with the manufacturer before consuming");
    const uniqueTips = [...new Set(tips)].slice(0, 2);
    tips.length = 0;
    if (uniqueTips.length > 0) {
      tips.push(es ? `Mejor alternativa: ${uniqueTips.join("; ")}.` : `Better alternative: ${uniqueTips.join("; ")}.`);
    } else {
      tips.push(es ? "Compara etiquetas de la misma categoría: prioriza menos azúcares, sodio y grasas saturadas por 100 g." : "Compare labels in the same category: favour less sugar, sodium and saturated fat per 100 g.");
    }
  }

  const breakdown = evaluation.applied.map((r) => {
    return {
      rule_id: r.ruleId,
      label: r.label[lang],
      dimension: r.dimension,
      points: r.points,
      evidence: r.evidence[lang],
    };
  });

  return {
    score_0_to_100: evaluation.score,
    grade_label: evaluation.grade,
    headline,
    pros: uniquePros,
    cons: uniqueCons,
    better_alternatives_tip: tips[0],
    score_breakdown: breakdown,
    is_provisional: evaluation.isProvisional,
    data_completeness: evaluation.completeness,
    profile_applied: evaluation.profileApplied,
    profile_flags: evaluation.profileApplied ? {
      allergenFlags: [],
      strictSodium: false,
      strictAddedSugar: false,
      strictRefinedCarbs: false,
      strictCaffeine: false,
      strictArtificialSweeteners: false,
      strictSyntheticColors: false,
      goalPostWorkout: false,
      isChild: false,
      isSenior: false,
      isPregnant: false,
    } : null,
    context_override_applied: evaluation.contextOverrideApplied,
    base_score_0_to_100: evaluation.baseScore,
  };
}