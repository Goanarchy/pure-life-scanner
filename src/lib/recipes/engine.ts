/**
 * Motor global de recetas multi-fuente (keyless, gran base de datos y variedad):
 * 1. TheMealDB API (28 países, filtros por ingrediente + área + categoría + aleatorio).
 * 2. DummyJSON Recipes API (50+ recetas globales estructuradas con calorías, rating y tiempo real).
 * 3. Wikipedia REST Summary API (historia, cultura y background del plato).
 * 4. Formatter engine (`formatter.ts`) para formato limpio y probabilidad transparente.
 */

import { evaluateIngredientMatch, extractCartIngredients } from "./ingredientsMap";
import {
  cleanTitle,
  computeRecipeProbability,
  dedupeIngredients,
  formatSteps,
  normalizeHttpsImage,
  trimBackground,
} from "./formatter";

export type RecipeFilter = "all" | "fast" | "easy" | "vegetarian" | "match";

export interface RecipeProfile {
  id: string;
  title: string;
  country: string;
  flag: string;
  category: string;
  imageUrl: string;
  background: string;
  prepTime: string;
  prepMinutes: number;
  servings: string;
  difficulty: "Fácil" | "Media" | "Avanzada";
  caloriesPerServing: number | null;
  rating: number | null;
  isVegetarian: boolean;
  sourceName: string;
  sourceUrl: string | null;
  videoUrl: string | null;
  videoIsSearch?: boolean;
  ingredients: { name: string; measure: string; have: boolean }[];
  missingToShow: { name: string; measure: string }[]; // SOLO poblado si ≤15%
  showMissingRuleApplied: boolean;
  matchPct: number;
  probabilityPct: number;
  instructions: string[];
  tags: string[];
}

const COUNTRY_FLAGS: Record<string, string> = {
  American: "🇺🇸",
  Asian: "🌏",
  Brazilian: "🇧🇷",
  British: "🇬🇧",
  Canadian: "🇨🇦",
  Chinese: "🇨🇳",
  Colombian: "🇨🇴",
  Croatian: "🇭🇷",
  Dutch: "🇳🇱",
  Egyptian: "🇪🇬",
  Filipino: "🇵🇭",
  French: "🇫🇷",
  Greek: "🇬🇷",
  Hawaiian: "🇺🇸",
  Indian: "🇮🇳",
  Irish: "🇮🇪",
  Italian: "🇮🇹",
  Jamaican: "🇯🇲",
  Japanese: "🇯🇵",
  Kenyan: "🇰🇪",
  Korean: "🇰🇷",
  Lebanese: "🇱🇧",
  Malaysian: "🇲🇾",
  Mediterranean: "🌊",
  Mexican: "🇲🇽",
  Moroccan: "🇲🇦",
  Pakistani: "🇵🇰",
  Peruvian: "🇵🇪",
  Polish: "🇵🇱",
  Portuguese: "🇵🇹",
  Russian: "🇷🇺",
  Spanish: "🇪🇸",
  Thai: "🇹🇭",
  Tunisian: "🇹🇳",
  Turkish: "🇹🇷",
  Ukrainian: "🇺🇦",
  Vietnamese: "🇻🇳",
  International: "🌎",
};

const COUNTRY_ES: Record<string, string> = {
  American: "Estados Unidos",
  Asian: "Asia",
  Brazilian: "Brasil",
  British: "Reino Unido",
  Canadian: "Canadá",
  Chinese: "China",
  Colombian: "Colombia",
  Croatian: "Croacia",
  Dutch: "Países Bajos",
  Egyptian: "Egipto",
  Filipino: "Filipinas",
  French: "Francia",
  Greek: "Grecia",
  Hawaiian: "Hawái",
  Indian: "India",
  Irish: "Irlanda",
  Italian: "Italia",
  Jamaican: "Jamaica",
  Japanese: "Japón",
  Kenyan: "Kenia",
  Korean: "Corea",
  Lebanese: "Líbano",
  Malaysian: "Malasia",
  Mediterranean: "Mediterránea",
  Mexican: "México",
  Moroccan: "Marruecos",
  Pakistani: "Pakistán",
  Peruvian: "Perú",
  Polish: "Polonia",
  Portuguese: "Portugal",
  Russian: "Rusia",
  Spanish: "España",
  Thai: "Tailandia",
  Tunisian: "Túnez",
  Turkish: "Turquía",
  Ukrainian: "Ucrania",
  Vietnamese: "Vietnam",
  International: "Internacional",
};

const ALL_AREAS = [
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
  "Chinese",
  "Egyptian",
  "Jamaican",
  "Portuguese",
  "Polish",
  "Canadian",
  "American",
  "British",
  "Malaysian",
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

interface DummyRecipeRaw {
  id: number;
  name: string;
  ingredients?: string[];
  instructions?: string[];
  prepTimeMinutes?: number;
  cookTimeMinutes?: number;
  servings?: number;
  difficulty?: string;
  cuisine?: string;
  caloriesPerServing?: number;
  tags?: string[];
  image?: string;
  rating?: number;
  mealType?: string[];
}

interface RawCandidate {
  id: string;
  title: string;
  area: string;
  category: string;
  imageUrl: string;
  rawIngredients: { name: string; measure: string }[];
  rawInstructions: string | string[];
  prepMinutes: number;
  servings: string;
  caloriesPerServing: number | null;
  rating: number | null;
  sourceName: string;
  sourceUrl: string | null;
  videoUrl: string | null;
  tags: string[];
  isVegetarian: boolean;
}

const mealCache = new Map<string, { at: number; meal: MealDbRaw }>();
const dummyCache: { at: number; items: DummyRecipeRaw[] } = { at: 0, items: [] };
const wikiCache = new Map<string, { at: number; text: string | null }>();
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

async function fetchJson<T>(url: string, timeoutMs = 4200): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "PureLifeScanner/2.2" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchDummyCatalog(): Promise<DummyRecipeRaw[]> {
  if (dummyCache.items.length > 0 && Date.now() - dummyCache.at < CACHE_TTL_MS) {
    return dummyCache.items;
  }
  const data = await fetchJson<{ recipes?: DummyRecipeRaw[] }>(
    "https://dummyjson.com/recipes?limit=50",
    4000,
  );
  const items = Array.isArray(data?.recipes) ? data!.recipes! : [];
  if (items.length > 0) {
    dummyCache.at = Date.now();
    dummyCache.items = items;
  }
  return items;
}

async function fetchWikiBackground(title: string, area: string, lang: "es" | "en"): Promise<string> {
  const key = `${lang}:${title.toLowerCase()}`;
  const hit = wikiCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    if (hit.text) return hit.text;
  } else {
    const host = lang === "es" ? "es.wikipedia.org" : "en.wikipedia.org";
    const data = await fetchJson<{ extract?: string; type?: string }>(
      `https://${host}/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/\s+/g, "_"))}`,
      2200,
    );
    const trimmed = data?.type === "standard" ? trimBackground(data.extract, 310) : null;
    wikiCache.set(key, { at: Date.now(), text: trimmed });
    if (trimmed) return trimmed;
    if (lang === "es") {
      const en = await fetchJson<{ extract?: string; type?: string }>(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/\s+/g, "_"))}`,
        2200,
      );
      const enTrimmed = en?.type === "standard" ? trimBackground(en.extract, 310) : null;
      if (enTrimmed) return enTrimmed;
    }
  }

  const countryLabel = lang === "es" ? (COUNTRY_ES[area] ?? area) : area;
  return lang === "es"
    ? `Receta representativa de la cocina de ${countryLabel}, elegida por su equilibrio de aromas, técnica casera y aprovechamiento de ingredientes.`
    : `Signature dish from ${countryLabel} cuisine, selected for balanced flavors, approachable home technique, and smart ingredient use.`;
}

function parseMealDbIngredients(meal: MealDbRaw): { name: string; measure: string }[] {
  const list: { name: string; measure: string }[] = [];
  for (let i = 1; i <= 20; i++) {
    const rawName = meal[`strIngredient${i}`];
    const rawMeasure = meal[`strMeasure${i}`];
    if (typeof rawName !== "string") continue;
    const name = rawName.trim();
    if (!name) continue;
    list.push({ name, measure: typeof rawMeasure === "string" ? rawMeasure.trim() : "" });
  }
  return list;
}

function splitDummyIngredient(line: string): { name: string; measure: string } {
  const m = line.match(/^(\d[\d\s\/.,]*(?:cups?|tbsp|tsp|oz|lbs?|g|kg|ml|cloves?|slices?|cans?|pinch|medium|large|small)?)\s+(.+)$/i);
  if (m) return { measure: m[1].trim(), name: m[2].trim() };
  return { measure: "", name: line.trim() };
}

function isVegCategoryOrTags(category: string, tags: string[], ings: { name: string }[]): boolean {
  const c = `${category} ${tags.join(" ")}`.toLowerCase();
  if (/\b(vegetarian|vegan|salad|pasta|side|breakfast|dessert)\b/.test(c)) {
    const hasMeat = ings.some((i) => /\b(chicken|beef|pork|bacon|ham|sausage|turkey|lamb|shrimp|salmon|fish|tuna)\b/i.test(i.name));
    if (!hasMeat) return true;
  }
  return false;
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

const CURATED_MEALDB_IDS = [
  "52772", "52819", "52977", "52785", "52795", "52959", "52844", "52940",
  "52874", "52931", "52807", "52915", "52855", "52904", "52978", "52928",
  "52802", "52804", "52832", "52948", "52963", "53013", "53026", "53049",
];

export async function findGlobalRecipes(opts: {
  cartTitles: string[];
  excludeIds?: string[];
  filter?: RecipeFilter;
  limit?: number;
  deep?: boolean;
  lang: "es" | "en";
}): Promise<{
  recipes: RecipeProfile[];
  cartIngredients: string[];
  totalPoolSize: number;
  possibleCount: number;
  possibleCapped: boolean;
  countries: { country: string; flag: string }[];
  sourcesUsed: string[];
}> {
  const { cartTitles, excludeIds = [], filter = "all", limit = 6, deep = false, lang } = opts;
  const excluded = new Set(excludeIds);
  const cartIngredients = extractCartIngredients(cartTitles);
  const mealIds = new Set<string>();
  const sourcesUsed = new Set<string>();

  // 1. DummyJSON (50+ recetas globales estructuradas con calorías/rating/tiempo)
  const dummyPromise = fetchDummyCatalog();

  // 2. TheMealDB por ingredientes del carrito (hasta 3 en paralelo)
  const searchIngs = cartIngredients.slice(0, 3);
  const ingQueries = searchIngs.map(async (ing) => {
    const data = await fetchJson<{ meals?: { idMeal: string }[] | null }>(
      `https://www.themealdb.com/api/json/v1/1/filter.php?i=${encodeURIComponent(ing)}`,
    );
    const list = Array.isArray(data?.meals) ? data!.meals! : [];
    for (const m of list.slice(0, 10)) mealIds.add(m.idMeal);
  });

  // 3. TheMealDB por países aleatorios para variedad real mundial (más países en modo deep)
  const rotatedAreas = [...ALL_AREAS].sort(() => Math.random() - 0.5).slice(0, deep ? 6 : 4);
  const areaQueries = rotatedAreas.map(async (area) => {
    const data = await fetchJson<{ meals?: { idMeal: string }[] | null }>(
      `https://www.themealdb.com/api/json/v1/1/filter.php?a=${encodeURIComponent(area)}`,
    );
    const list = Array.isArray(data?.meals) ? data!.meals! : [];
    for (const m of list.slice(0, 6)) mealIds.add(m.idMeal);
  });

  // 4. Si el filtro es vegetarian, agrega catálogo vegetariano oficial
  const vegPromise =
    filter === "vegetarian"
      ? fetchJson<{ meals?: { idMeal: string }[] | null }>(
          "https://www.themealdb.com/api/json/v1/1/filter.php?c=Vegetarian",
        ).then((d) => {
          for (const m of (d?.meals ?? []).slice(0, 14)) mealIds.add(m.idMeal);
        })
      : Promise.resolve();

  const [dummyList] = await Promise.all([dummyPromise, ...ingQueries, ...areaQueries, vegPromise]);

  for (const cid of CURATED_MEALDB_IDS) mealIds.add(cid);

  // Construir pool combinado y normalizado
  const candidates: RawCandidate[] = [];

  if (dummyList.length > 0) {
    sourcesUsed.add("DummyJSON");
    for (const d of dummyList) {
      const img = normalizeHttpsImage(d.image);
      if (!img) continue;
      const rawIngs = (d.ingredients ?? []).map(splitDummyIngredient);
      const tags = [...(d.tags ?? []), ...(d.mealType ?? [])].slice(0, 5);
      const prepMinutes = (d.prepTimeMinutes ?? 15) + (d.cookTimeMinutes ?? 15);
      candidates.push({
        id: `dj-${d.id}`,
        title: cleanTitle(d.name),
        area: d.cuisine ?? "International",
        category: d.mealType?.[0] ?? (lang === "es" ? "Plato principal" : "Main course"),
        imageUrl: img,
        rawIngredients: rawIngs,
        rawInstructions: d.instructions ?? [],
        prepMinutes,
        servings: d.servings ? String(d.servings) : "2–4",
        caloriesPerServing: typeof d.caloriesPerServing === "number" ? Math.round(d.caloriesPerServing) : null,
        rating: typeof d.rating === "number" ? Math.round(d.rating * 10) / 10 : null,
        sourceName: "DummyJSON Recipes + Wikipedia",
        sourceUrl: null,
        videoUrl: null,
        tags,
        isVegetarian: isVegCategoryOrTags(d.mealType?.join(" ") ?? "", tags, rawIngs),
      });
    }
  }

  // Cargar detalles de un subconjunto fresco de TheMealDB
  const freshMealIds = [...mealIds].filter((id) => !excluded.has(id)).slice(0, deep ? 22 : 14);
  const mealDetails = (await Promise.all(freshMealIds.map((id) => lookupMeal(id)))).filter(
    (m): m is MealDbRaw => Boolean(m && m.strMeal && m.strMealThumb),
  );
  if (mealDetails.length > 0) sourcesUsed.add("TheMealDB");

  for (const meal of mealDetails) {
    const img = normalizeHttpsImage(meal.strMealThumb);
    if (!img) continue;
    const rawIngs = parseMealDbIngredients(meal);
    const tags = (meal.strTags ?? "").split(",").map((t) => t.trim()).filter(Boolean);
    const isVeg = isVegCategoryOrTags(meal.strCategory ?? "", tags, rawIngs);
    const estMin = rawIngs.length <= 7 ? 20 : rawIngs.length <= 12 ? 35 : 50;
    candidates.push({
      id: meal.idMeal,
      title: cleanTitle(meal.strMeal),
      area: meal.strArea ?? "International",
      category: meal.strCategory ?? (lang === "es" ? "Plato principal" : "Main course"),
      imageUrl: img,
      rawIngredients: rawIngs,
      rawInstructions: meal.strInstructions ?? "",
      prepMinutes: estMin,
      servings: "2–4",
      caloriesPerServing: null,
      rating: null,
      sourceName: "TheMealDB + Wikipedia",
      sourceUrl: meal.strSource && meal.strSource.startsWith("http") ? meal.strSource : null,
      videoUrl: meal.strYoutube && meal.strYoutube.startsWith("http") ? meal.strYoutube : null,
      tags,
      isVegetarian: isVeg,
    });
  }

  const totalPoolSize = candidates.length;

  // Países únicos y conteo de recetas posibles con tope "más de 30"
  const countryMap = new Map<string, string>();
  for (const c of candidates) {
    const label = lang === "es" ? (COUNTRY_ES[c.area] ?? c.area) : c.area;
    if (!countryMap.has(label)) countryMap.set(label, COUNTRY_FLAGS[c.area] ?? "🌍");
  }
  const countries = [...countryMap.entries()].map(([country, flag]) => ({ country, flag }));
  const rawPossible = Math.max(candidates.length, mealIds.size + (dummyList.length > 0 ? dummyList.length : 0));
  const possibleCapped = rawPossible > 30;
  const possibleCount = possibleCapped ? 30 : rawPossible;

  // Aplicar filtro seleccionado por el usuario
  const filtered = candidates.filter((c) => {
    if (filter === "fast") return c.prepMinutes <= 25;
    if (filter === "easy") return c.rawIngredients.length <= 8;
    if (filter === "vegetarian") return c.isVegetarian;
    return true;
  });

  const workingPool = filtered.length >= 2 ? filtered : candidates;

  // Evaluar compatibilidad + probabilidades
  const scored = workingPool.map((c) => {
    const cleanIngs = dedupeIngredients(c.rawIngredients, lang);
    const evalMatch = evaluateIngredientMatch(cleanIngs, cartIngredients);
    const prob = computeRecipeProbability({
      matchPct: evalMatch.matchPct,
      isVegetarianOrSeafood: c.isVegetarian || /seafood|fish|salmon|shrimp|tuna/i.test(c.category),
      caloriesPerServing: c.caloriesPerServing,
      rating: c.rating,
      isNewCuisine: true,
      isExcluded: excluded.has(c.id),
    });
    return { c, cleanIngs, evalMatch, prob };
  });

  // Ordenar: no excluidas -> cumplen ≤15% -> probabilidad descendente -> leve azar para variedad
  scored.sort((a, b) => {
    const aEx = excluded.has(a.c.id) ? 1 : 0;
    const bEx = excluded.has(b.c.id) ? 1 : 0;
    if (aEx !== bEx) return aEx - bEx;
    if (filter === "match" || a.evalMatch.showMissing !== b.evalMatch.showMissing) {
      if (a.evalMatch.showMissing !== b.evalMatch.showMissing) {
        return a.evalMatch.showMissing ? -1 : 1;
      }
    }
    return b.prob.probabilityPct - a.prob.probabilityPct || Math.random() - 0.5;
  });

  // Garantizar diversidad de países
  const picked: typeof scored = [];
  const usedAreas = new Set<string>();
  for (const item of scored) {
    if (picked.length >= limit) break;
    if (!usedAreas.has(item.c.area)) {
      usedAreas.add(item.c.area);
      picked.push(item);
    }
  }
  for (const item of scored) {
    if (picked.length >= limit) break;
    if (!picked.includes(item)) picked.push(item);
  }

  sourcesUsed.add("Wikipedia");

  const profiles = await Promise.all(
    picked.map(async ({ c, cleanIngs, evalMatch, prob }): Promise<RecipeProfile> => {
      const country = lang === "es" ? (COUNTRY_ES[c.area] ?? c.area) : c.area;
      const background = await fetchWikiBackground(c.title, c.area, lang);
      const steps = formatSteps(c.rawInstructions);
      const difficulty: RecipeProfile["difficulty"] =
        cleanIngs.length <= 7 && steps.length <= 5 ? "Fácil" : cleanIngs.length <= 12 ? "Media" : "Avanzada";

      return {
        id: c.id,
        title: c.title,
        country,
        flag: COUNTRY_FLAGS[c.area] ?? "🌍",
        category: c.category,
        imageUrl: c.imageUrl,
        background,
        prepTime: `${c.prepMinutes} min`,
        prepMinutes: c.prepMinutes,
        servings: c.servings,
        difficulty,
        caloriesPerServing: c.caloriesPerServing,
        rating: c.rating,
        isVegetarian: c.isVegetarian,
        sourceName: c.sourceName,
        sourceUrl: c.sourceUrl,
        videoUrl:
          c.videoUrl ??
          `https://www.youtube.com/results?search_query=${encodeURIComponent(`${c.title} recipe tutorial`)}`,
        videoIsSearch: !c.videoUrl,
        ingredients: cleanIngs.map((i) => ({
          name: i.name,
          measure: i.measure,
          have: evalMatch.matched.some((m) => m.name.toLowerCase() === i.name.toLowerCase()),
        })),
        // Regla estricta: SOLO mostrar faltantes si representan ≤ 15% del total
        missingToShow: evalMatch.showMissing ? evalMatch.missing : [],
        showMissingRuleApplied: evalMatch.showMissing,
        matchPct: evalMatch.matchPct,
        probabilityPct: prob.probabilityPct,
        instructions: steps,
        tags: [...new Set(c.tags)].slice(0, 4),
      };
    }),
  );

  return {
    recipes: profiles,
    cartIngredients,
    totalPoolSize,
    possibleCount,
    possibleCapped,
    countries,
    sourcesUsed: [...sourcesUsed],
  };
}
