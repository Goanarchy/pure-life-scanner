/**
 * Motor global de recetas multi-fuente (keyless, alta variedad mundial):
 * 1. TheMealDB API (25+ países, fotos HD reales, ingredientes, pasos, YouTube).
 * 2. Wikipedia REST Summary API (historia, cultura y background del plato).
 * 3. Banco curado internacional de respaldo (si el carrito tiene pocos ingredientes
 *    o una fuente externa falla).
 */

import { evaluateIngredientMatch, extractCartIngredients } from "./ingredientsMap";

export interface RecipeProfile {
  id: string;
  title: string;
  country: string;
  flag: string;
  category: string;
  imageUrl: string;
  background: string;
  prepTime: string;
  servings: string;
  difficulty: "Fácil" | "Media" | "Avanzada";
  sourceName: string;
  sourceUrl: string | null;
  videoUrl: string | null;
  ingredients: { name: string; measure: string; have: boolean }[];
  missingToShow: { name: string; measure: string }[]; // SOLO poblado si ≤15%
  showMissingRuleApplied: boolean;
  matchPct: number;
  instructions: string[];
  tags: string[];
}

const COUNTRY_FLAGS: Record<string, string> = {
  American: "🇺🇸",
  British: "🇬🇧",
  Canadian: "🇨🇦",
  Chinese: "🇨🇳",
  Croatian: "🇭🇷",
  Dutch: "🇳🇱",
  Egyptian: "🇪🇬",
  Filipino: "🇵🇭",
  French: "🇫🇷",
  Greek: "🇬🇷",
  Indian: "🇮🇳",
  Irish: "🇮🇪",
  Italian: "🇮🇹",
  Jamaican: "🇯🇲",
  Japanese: "🇯🇵",
  Kenyan: "🇰🇪",
  Malaysian: "🇲🇾",
  Mexican: "🇲🇽",
  Moroccan: "🇲🇦",
  Polish: "🇵🇱",
  Portuguese: "🇵🇹",
  Russian: "🇷🇺",
  Spanish: "🇪🇸",
  Thai: "🇹🇭",
  Tunisian: "🇹🇳",
  Turkish: "🇹🇷",
  Ukrainian: "🇺🇦",
  Vietnamese: "🇻🇳",
  Colombian: "🇨🇴",
  Peruvian: "🇵🇪",
  Lebanese: "🇱🇧",
  International: "🌎",
};

const COUNTRY_ES: Record<string, string> = {
  American: "Estados Unidos",
  British: "Reino Unido",
  Canadian: "Canadá",
  Chinese: "China",
  Croatian: "Croacia",
  Dutch: "Países Bajos",
  Egyptian: "Egipto",
  Filipino: "Filipinas",
  French: "Francia",
  Greek: "Grecia",
  Indian: "India",
  Irish: "Irlanda",
  Italian: "Italia",
  Jamaican: "Jamaica",
  Japanese: "Japón",
  Kenyan: "Kenia",
  Malaysian: "Malasia",
  Mexican: "México",
  Moroccan: "Marruecos",
  Polish: "Polonia",
  Portuguese: "Portugal",
  Russian: "Rusia",
  Spanish: "España",
  Thai: "Tailandia",
  Tunisian: "Túnez",
  Turkish: "Turquía",
  Ukrainian: "Ucrania",
  Vietnamese: "Vietnam",
  Colombian: "Colombia",
  Peruvian: "Perú",
  Lebanese: "Líbano",
  International: "Internacional",
};

const FALLBACK_AREAS = [
  "Japanese",
  "Italian",
  "Mexican",
  "Spanish",
  "Thai",
  "Indian",
  "Moroccan",
  "Greek",
  "French",
  "Turkish",
  "Vietnamese",
  "British",
];

interface MealDbRaw {
  idMeal: string;
  strMeal: string;
  strCategory?: string;
  strArea?: string;
  strInstructions?: string;
  strMealThumb?: string;
  strTags?: string | null;
  strYoutube?: string | null;
  strSource?: string | null;
  [key: string]: unknown;
}

const mealCache = new Map<string, { at: number; meal: MealDbRaw }>();
const wikiCache = new Map<string, { at: number; text: string | null }>();
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

async function fetchJson<T>(url: string, timeoutMs = 4200): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "PureLifeScanner/2.1" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchWikiBackground(title: string, area: string, lang: "es" | "en"): Promise<string> {
  const key = `${lang}:${title.toLowerCase()}`;
  const hit = wikiCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    if (hit.text) return hit.text;
  } else {
    const host = lang === "es" ? "es.wikipedia.org" : "en.wikipedia.org";
    const enData = await fetchJson<{ extract?: string; type?: string }>(
      `https://${host}/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/\s+/g, "_"))}`,
      2600,
    );
    const txt =
      enData?.type === "standard" && typeof enData.extract === "string" && enData.extract.length > 40
        ? enData.extract.slice(0, 340).trim()
        : null;
    wikiCache.set(key, { at: Date.now(), text: txt });
    if (txt) return txt;
    // Fallback al resumen de Wikipedia en inglés si ES no tuvo página exacta
    if (lang === "es") {
      const enFallback = await fetchJson<{ extract?: string; type?: string }>(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/\s+/g, "_"))}`,
        2400,
      );
      if (enFallback?.type === "standard" && typeof enFallback.extract === "string" && enFallback.extract.length > 40) {
        return enFallback.extract.slice(0, 340).trim();
      }
    }
  }

  const countryLabel = lang === "es" ? (COUNTRY_ES[area] ?? area) : area;
  return lang === "es"
    ? `Plato tradicional de la gastronomía de ${countryLabel}, seleccionado para aprovechar ingredientes clave con equilibrio de sabor y textura.`
    : `Traditional dish from ${countryLabel} cuisine, selected to showcase key ingredients with balanced flavor and texture.`;
}

function parseMealIngredients(meal: MealDbRaw): { name: string; measure: string }[] {
  const list: { name: string; measure: string }[] = [];
  for (let i = 1; i <= 20; i++) {
    const rawName = meal[`strIngredient${i}`];
    const rawMeasure = meal[`strMeasure${i}`];
    if (typeof rawName !== "string") continue;
    const name = rawName.trim();
    if (!name) continue;
    const measure = typeof rawMeasure === "string" ? rawMeasure.trim() : "";
    list.push({ name, measure });
  }
  return list;
}

function splitInstructions(raw: string | undefined): string[] {
  if (!raw) return [];
  const cleaned = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  const byLines = cleaned
    .split(/\n+/)
    .map((s) => s.replace(/^\d+[\.\)]\s*/, "").trim())
    .filter((s) => s.length >= 12);
  if (byLines.length >= 2) return byLines.slice(0, 12);
  return cleaned
    .split(/(?<=\.)\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12)
    .slice(0, 12);
}

async function lookupMeal(id: string): Promise<MealDbRaw | null> {
  const hit = mealCache.get(id);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.meal;
  const data = await fetchJson<{ meals?: MealDbRaw[] }>(
    `https://www.themealdb.com/api/json/v1/1/lookup.php?i=${encodeURIComponent(id)}`,
  );
  const meal = data?.meals?.[0] ?? null;
  if (meal) mealCache.set(id, { at: Date.now(), meal });
  return meal;
}

/** Banco curado global de respaldo con fotos reales de TheMealDB. */
const CURATED_IDS = [
  "52772", // Teriyaki Chicken Casserole (Japanese)
  "52819", // Cajun spiced fish tacos (Mexican)
  "52977", // Corba (Turkish)
  "52785", // Dal fry (Indian)
  "52795", // Chicken Handi (Indian)
  "52959", // Baked salmon with fennel & tomatoes (British)
  "52844", // Lasagne (Italian)
  "52940", // Brown Stew Chicken (Jamaican)
  "52874", // Beef and Mustard Pie (British)
  "52931", // Sugar Pie (Canadian)
  "52807", // Baingan Bharta (Indian)
  "52915", // French Omelette (French)
  "52855", // Banana Pancakes (American)
  "52904", // Beef Bourguignon (French)
  "52978", // Kumpir (Turkish)
  "52928", // BeaverTails (Canadian)
];

export async function findGlobalRecipes(opts: {
  cartTitles: string[];
  excludeIds?: string[];
  limit?: number;
  lang: "es" | "en";
}): Promise<{ recipes: RecipeProfile[]; cartIngredients: string[]; sourceCount: number }> {
  const { cartTitles, excludeIds = [], limit = 4, lang } = opts;
  const excluded = new Set(excludeIds);
  const cartIngredients = extractCartIngredients(cartTitles);
  const candidateIds = new Set<string>();

  // 1. Buscar por ingredientes detectados del carrito (hasta 3 en paralelo)
  const searchIngs = cartIngredients.slice(0, 3);
  await Promise.all(
    searchIngs.map(async (ing) => {
      const data = await fetchJson<{ meals?: { idMeal: string }[] | null }>(
        `https://www.themealdb.com/api/json/v1/1/filter.php?i=${encodeURIComponent(ing)}`,
      );
      const list = Array.isArray(data?.meals) ? data!.meals! : [];
      for (const m of list.slice(0, 8)) {
        if (!excluded.has(m.idMeal)) candidateIds.add(m.idMeal);
      }
    }),
  );

  // 2. Diversificar por países para no repetir ni quedarnos cortos
  const rotatedAreas = [...FALLBACK_AREAS].sort(() => Math.random() - 0.5).slice(0, 2);
  if (candidateIds.size < 10) {
    await Promise.all(
      rotatedAreas.map(async (area) => {
        const data = await fetchJson<{ meals?: { idMeal: string }[] | null }>(
          `https://www.themealdb.com/api/json/v1/1/filter.php?a=${encodeURIComponent(area)}`,
        );
        const list = Array.isArray(data?.meals) ? data!.meals! : [];
        for (const m of list.slice(0, 6)) {
          if (!excluded.has(m.idMeal)) candidateIds.add(m.idMeal);
        }
      }),
    );
  }

  // 3. Respaldo curado global
  for (const cid of CURATED_IDS) {
    if (!excluded.has(cid)) candidateIds.add(cid);
  }

  // Mezclar ligeramente manteniendo prioridad en candidatos reales del carrito
  const idsPool = [...candidateIds].slice(0, 14);
  const details = (await Promise.all(idsPool.map((id) => lookupMeal(id)))).filter(
    (m): m is MealDbRaw => Boolean(m && m.strMeal && m.strMealThumb),
  );

  // Evaluar coincidencia + regla ≤15%
  const scored = details.map((meal) => {
    const rawIngs = parseMealIngredients(meal);
    const evalMatch = evaluateIngredientMatch(rawIngs, cartIngredients);
    return { meal, rawIngs, evalMatch };
  });

  // Ordenar: primero los que cumplen ≤15% faltantes, luego mayor % de coincidencia
  scored.sort((a, b) => {
    if (a.evalMatch.showMissing !== b.evalMatch.showMissing) {
      return a.evalMatch.showMissing ? -1 : 1;
    }
    return b.evalMatch.matchPct - a.evalMatch.matchPct || Math.random() - 0.5;
  });

  // Garantizar variedad de países entre las recetas devueltas
  const picked: typeof scored = [];
  const usedAreas = new Set<string>();
  for (const item of scored) {
    if (picked.length >= limit) break;
    const area = item.meal.strArea ?? "International";
    if (!usedAreas.has(area) || scored.length <= limit) {
      usedAreas.add(area);
      picked.push(item);
    }
  }
  for (const item of scored) {
    if (picked.length >= limit) break;
    if (!picked.includes(item)) picked.push(item);
  }

  const profiles = await Promise.all(
    picked.map(async ({ meal, rawIngs, evalMatch }): Promise<RecipeProfile> => {
      const area = meal.strArea ?? "International";
      const country = lang === "es" ? (COUNTRY_ES[area] ?? area) : area;
      const background = await fetchWikiBackground(meal.strMeal, area, lang);
      const steps = splitInstructions(meal.strInstructions);
      const diff: RecipeProfile["difficulty"] =
        rawIngs.length <= 7 && steps.length <= 5 ? "Fácil" : rawIngs.length <= 12 ? "Media" : "Avanzada";

      return {
        id: meal.idMeal,
        title: meal.strMeal,
        country,
        flag: COUNTRY_FLAGS[area] ?? "🌍",
        category: meal.strCategory ?? (lang === "es" ? "Plato principal" : "Main course"),
        imageUrl: meal.strMealThumb!,
        background,
        prepTime: diff === "Fácil" ? "20 min" : diff === "Media" ? "35 min" : "55 min",
        servings: "2–4",
        difficulty: diff,
        sourceName: "TheMealDB + Wikipedia",
        sourceUrl: meal.strSource && meal.strSource.startsWith("http") ? meal.strSource : null,
        videoUrl: meal.strYoutube && meal.strYoutube.startsWith("http") ? meal.strYoutube : null,
        ingredients: rawIngs.map((i) => ({
          name: i.name,
          measure: i.measure,
          have: evalMatch.matched.some((m) => m.name === i.name),
        })),
        // Regla estricta: SOLO mostrar lista de faltantes si son ≤ 15% del total
        missingToShow: evalMatch.showMissing ? evalMatch.missing : [],
        showMissingRuleApplied: evalMatch.showMissing,
        matchPct: evalMatch.matchPct,
        instructions: steps,
        tags: (meal.strTags ?? "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 4),
      };
    }),
  );

  return {
    recipes: profiles,
    cartIngredients,
    sourceCount: 2 + (profiles.length > 0 ? 1 : 0),
  };
}
