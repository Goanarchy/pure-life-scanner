/**
 * Motor de procesamiento y formato uniforme para recetas de múltiples fuentes
 * (TheMealDB, DummyJSON, Wikipedia). Limpia títulos, medidas, pasos, fotos y
 * calcula una probabilidad transparente de compatibilidad con el carrito.
 */

export interface FormattedIngredient {
  name: string;
  measure: string;
  have: boolean;
}

export interface RecipeScoreBreakdown {
  ingredientPct: number;
  healthBonus: number;
  diversityBonus: number;
  freshnessBonus: number;
  probabilityPct: number;
}

export function cleanTitle(raw: string): string {
  const s = raw
    .replace(/\s+/g, " ")
    .replace(/[.,;:\s]+$/, "")
    .trim();
  if (!s) return "Receta";
  if (s === s.toUpperCase() && /[A-Z]{4}/.test(s)) {
    return s
      .toLowerCase()
      .replace(/(^|\s)([a-záéíóúüñ])/g, (_m, p1: string, p2: string) => p1 + p2.toUpperCase());
  }
  return s;
}

export function normalizeHttpsImage(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed.startsWith("http://") ? trimmed.replace("http://", "https://") : trimmed);
    if (u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function formatMeasure(raw: string | null | undefined, lang: "es" | "en"): string {
  if (!raw) return "";
  let s = raw.replace(/\s+/g, " ").trim();
  if (!s || /^(null|undefined|to taste|as needed)$/i.test(s)) {
    return lang === "es" && /to taste|as needed/i.test(s) ? "al gusto" : "";
  }
  if (lang === "es") {
    s = s
      .replace(/\b(tbsp|tbsps|tbs|tablespoons?)\b/gi, "cda")
      .replace(/\b(tsp|tsps|teaspoons?)\b/gi, "cdta")
      .replace(/\bcups?\b/gi, "taza")
      .replace(/\bcloves?\b/gi, "diente(s)")
      .replace(/\bpinch\b/gi, "pizca")
      .replace(/\bhandful\b/gi, "puñado")
      .replace(/\bslices?\b/gi, "rebanada(s)")
      .replace(/\bbunch\b/gi, "manojo")
      .replace(/\bcan\b/gi, "lata")
      .replace(/\bsmall\b/gi, "peq.")
      .replace(/\bmedium\b/gi, "med.")
      .replace(/\blarge\b/gi, "grande");
  } else {
    s = s
      .replace(/\b(tbs|tbsp\.?)\b/gi, "tbsp")
      .replace(/\b(tsp\.?)\b/gi, "tsp");
  }
  return s;
}

export function dedupeIngredients(
  list: { name: string; measure: string }[],
  lang: "es" | "en",
): { name: string; measure: string }[] {
  const seen = new Set<string>();
  const out: { name: string; measure: string }[] = [];
  for (const item of list) {
    const cleanName = item.name.replace(/\s+/g, " ").trim();
    if (!cleanName || cleanName.length < 2 || /^(null|undefined)$/i.test(cleanName)) continue;
    const key = cleanName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name: cleanName.charAt(0).toUpperCase() + cleanName.slice(1),
      measure: formatMeasure(item.measure, lang),
    });
  }
  return out;
}

export function formatSteps(raw: string | string[] | undefined): string[] {
  const parts = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split(/\n+/)
      : [];

  const cleaned: string[] = [];
  for (const p of parts) {
    const s = p
      .replace(/^(step\s*\d+\s*[:\.\-]?|\d+[\.\)\-]\s*)/i, "")
      .replace(/\s+/g, " ")
      .trim();
    if (s.length < 10) continue;
    cleaned.push(s.endsWith(".") || s.endsWith("!") ? s : `${s}.`);
  }

  if (cleaned.length >= 2) return cleaned.slice(0, 12);

  // Fallback si la fuente vino en un solo párrafo largo
  if (cleaned.length === 1 && cleaned[0].length > 160) {
    return cleaned[0]
      .split(/(?<=\.)\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 12)
      .slice(0, 12);
  }
  return cleaned;
}

export function trimBackground(raw: string | null | undefined, maxChars = 320): string | null {
  if (!raw) return null;
  const clean = raw.replace(/\s+/g, " ").trim();
  if (clean.length < 35) return null;
  if (clean.length <= maxChars) return clean;
  const sliced = clean.slice(0, maxChars);
  const lastPeriod = sliced.lastIndexOf(".");
  return lastPeriod > 40 ? sliced.slice(0, lastPeriod + 1) : `${sliced.trim()}…`;
}

/**
 * Calcula una probabilidad ponderada (0–99%) combinando coincidencia real de
 * ingredientes, salud/calidad, diversidad de país y frescura (no repetida).
 */
export function computeRecipeProbability(opts: {
  matchPct: number;
  isVegetarianOrSeafood: boolean;
  caloriesPerServing: number | null;
  rating: number | null;
  isNewCuisine: boolean;
  isExcluded: boolean;
}): RecipeScoreBreakdown {
  const ingredientPct = Math.max(0, Math.min(100, opts.matchPct));
  let healthBonus = 0;
  if (opts.isVegetarianOrSeafood) healthBonus += 8;
  if (opts.caloriesPerServing !== null && opts.caloriesPerServing <= 480) healthBonus += 5;
  if (opts.rating !== null && opts.rating >= 4.4) healthBonus += 4;

  const diversityBonus = opts.isNewCuisine ? 8 : 0;
  const freshnessBonus = opts.isExcluded ? -30 : 6;

  const rawScore = ingredientPct * 0.65 + healthBonus + diversityBonus + freshnessBonus + 12;
  const probabilityPct = Math.max(12, Math.min(99, Math.round(rawScore)));

  return {
    ingredientPct,
    healthBonus,
    diversityBonus,
    freshnessBonus,
    probabilityPct,
  };
}
