/**
 * USDA FoodData Central — Official US branded food & nutrition client.
 * Uses USDA_API_KEY when configured, falling back to DEMO_KEY (rate-limited).
 * Provides verified nutrition panels (per 100 g/ml) and ingredients lists
 * when a barcode scan is performed without a photo or when vision misses values.
 */

import { emptyNutrientPanel, type NutrientPanel } from "@/lib/contracts/schemas";

export interface UsdaLookup {
  ok: boolean;
  found: boolean;
  fdcId: number | null;
  gtinUpc: string | null;
  brand: string | null;
  name: string | null;
  category: string | null;
  servingSize: string | null;
  basisUnit: "g" | "ml" | "unknown";
  per100: NutrientPanel | null;
  ingredientsRaw: string[];
}

interface UsdaFoodNutrient {
  nutrientId?: number;
  nutrientName?: string;
  unitName?: string;
  value?: number;
}

interface UsdaFood {
  fdcId?: number;
  description?: string;
  brandOwner?: string;
  brandName?: string;
  gtinUpc?: string;
  brandedFoodCategory?: string;
  ingredients?: string;
  servingSize?: number;
  servingSizeUnit?: string;
  foodNutrients?: UsdaFoodNutrient[];
}

const EMPTY_USDA: UsdaLookup = {
  ok: true,
  found: false,
  fdcId: null,
  gtinUpc: null,
  brand: null,
  name: null,
  category: null,
  servingSize: null,
  basisUnit: "unknown",
  per100: null,
  ingredientsRaw: [],
};

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 300;
const cache = new Map<string, { at: number; value: UsdaLookup }>();

function setCache(key: string, value: UsdaLookup): void {
  const now = Date.now();
  if (cache.size >= CACHE_MAX) {
    for (const [k, v] of cache) {
      if (now - v.at >= CACHE_TTL_MS) cache.delete(k);
    }
    while (cache.size >= CACHE_MAX) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }
  cache.set(key, { at: now, value });
}

function cleanStr(v: unknown, max = 140): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  if (!s) return null;
  return s.length > max ? s.slice(0, max).trim() : s;
}

function titleCaseIfAllCaps(s: string | null): string | null {
  if (!s) return null;
  if (s === s.toUpperCase() && /[A-Z]{3}/.test(s)) {
    return s
      .toLowerCase()
      .replace(/(^|[\s\-/&,])([a-záéíóúüñ])/g, (_m, p1: string, p2: string) => p1 + p2.toUpperCase());
  }
  return s;
}

function splitIngredients(raw: string | undefined): string[] {
  if (!raw) return [];
  const out: string[] = [];
  let buf = "";
  let depth = 0;
  for (const ch of raw) {
    if (ch === "(" || ch === "[") depth++;
    else if ((ch === ")" || ch === "]") && depth > 0) depth--;
    if ((ch === "," || ch === ";") && depth === 0) {
      const clean = buf.trim().replace(/\.$/, "");
      if (clean) out.push(clean);
      buf = "";
    } else {
      buf += ch;
    }
  }
  const last = buf.trim().replace(/\.$/, "");
  if (last) out.push(last);
  return out.filter((s) => s.length >= 2).slice(0, 60);
}

/** Maps USDA FoodData Central nutrientIds to our canonical NutrientPanel (per 100 g/ml). */
function mapNutrients(list: UsdaFoodNutrient[] | undefined): NutrientPanel | null {
  if (!Array.isArray(list) || list.length === 0) return null;
  const panel = emptyNutrientPanel();
  let count = 0;
  for (const n of list) {
    const val = typeof n.value === "number" && Number.isFinite(n.value) ? n.value : null;
    if (val === null) continue;
    const unit = (n.unitName ?? "").toUpperCase();
    switch (n.nutrientId) {
      case 1008:
        if (unit === "KCAL" || !unit) { panel.energy_kcal = val; count++; }
        break;
      case 1062:
        panel.energy_kj = val; count++;
        break;
      case 1004:
        panel.total_fat_g = val; count++;
        break;
      case 1258:
        panel.saturated_fat_g = val; count++;
        break;
      case 1257:
        panel.trans_fat_g = val; count++;
        break;
      case 1253:
        panel.cholesterol_mg = val; count++;
        break;
      case 1093:
        panel.sodium_mg = val; count++;
        break;
      case 1005:
        panel.total_carbohydrate_g = val; count++;
        break;
      case 1079:
        panel.dietary_fiber_g = val; count++;
        break;
      case 2000:
      case 1063:
        panel.total_sugars_g = val; count++;
        break;
      case 1235:
        panel.added_sugars_g = val; count++;
        break;
      case 1003:
        panel.protein_g = val; count++;
        break;
      case 1114:
        panel.vitamin_d_mcg = unit === "IU" ? Math.round(val * 0.025 * 100) / 100 : val;
        count++;
        break;
      case 1087:
        panel.calcium_mg = val; count++;
        break;
      case 1089:
        panel.iron_mg = val; count++;
        break;
      case 1092:
        panel.potassium_mg = val; count++;
        break;
      default:
        break;
    }
  }
  return count > 0 ? panel : null;
}

/** Searches USDA FoodData Central by barcode (GTIN/UPC) or brand+name. Never throws. */
export async function fetchUsdaFood(
  query: { barcode?: string | null; brand?: string | null; name?: string | null },
  apiKey?: string,
  timeoutMs = 3500,
  signal?: AbortSignal,
): Promise<UsdaLookup> {
  const code = (query.barcode ?? "").replace(/\D/g, "");
  const searchTerm =
    code.length >= 8 && code.length <= 14
      ? code
      : [query.brand, query.name].filter(Boolean).join(" ").trim();

  if (searchTerm.length < 3) return EMPTY_USDA;

  const cacheKey = `usda:${searchTerm.toLowerCase()}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

  const key = (apiKey ?? "").trim() || "DEMO_KEY";
  const timeout = AbortSignal.timeout(timeoutMs);
  const reqSignal =
    signal && typeof AbortSignal.any === "function"
      ? AbortSignal.any([signal, timeout])
      : timeout;

  try {
    const url = `https://api.nal.usda.gov/fdc/v1/foods/search?query=${encodeURIComponent(searchTerm)}&dataType=Branded&pageSize=3&api_key=${encodeURIComponent(key)}`;
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: reqSignal,
    });
    if (!res.ok) return { ...EMPTY_USDA, ok: false };

    const data = (await res.json().catch(() => null)) as { foods?: UsdaFood[] } | null;
    const foods = data?.foods ?? [];
    if (foods.length === 0) {
      setCache(cacheKey, EMPTY_USDA);
      return EMPTY_USDA;
    }

    // Prefer exact GTIN/UPC match when searching by barcode; when searching by text,
    // verify brand compatibility and name overlap instead of blindly taking foods[0].
    let match: UsdaFood | undefined;
    if (code.length >= 8) {
      match = foods.find((f) => {
        const g = (f.gtinUpc ?? "").replace(/\D/g, "");
        return g === code || g === "0" + code || "0" + g === code || g.padStart(14, "0") === code.padStart(14, "0");
      });
    } else {
      const norm = (s: string | null | undefined) =>
        (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
      const qBrand = norm(query.brand);
      const qNameTokens = norm(query.name).split(" ").filter((t) => t.length >= 2);
      match = foods.find((f) => {
        const cBrand = norm(f.brandName ?? f.brandOwner);
        if (qBrand && cBrand && !(cBrand.includes(qBrand) || qBrand.includes(cBrand))) return false;
        const cName = norm(f.description);
        if (qNameTokens.length === 0) return Boolean(qBrand && cBrand);
        const hits = qNameTokens.filter((t) => cName.includes(t)).length;
        return hits / qNameTokens.length >= 0.6;
      });
    }

    if (!match) {
      setCache(cacheKey, EMPTY_USDA);
      return EMPTY_USDA;
    }

    const sUnit = (match.servingSizeUnit ?? "").toLowerCase();
    const basisUnit: "g" | "ml" | "unknown" =
      sUnit === "ml" || sUnit === "fl oz" || sUnit === "l" ? "ml" : "g";
    const servingSize =
      typeof match.servingSize === "number" && match.servingSizeUnit
        ? `${match.servingSize} ${match.servingSizeUnit}`
        : null;

    const result: UsdaLookup = {
      ok: true,
      found: true,
      fdcId: match.fdcId ?? null,
      gtinUpc: match.gtinUpc ?? null,
      brand: titleCaseIfAllCaps(cleanStr(match.brandName ?? match.brandOwner, 80)),
      name: titleCaseIfAllCaps(cleanStr(match.description, 140)),
      category: titleCaseIfAllCaps(cleanStr(match.brandedFoodCategory, 80)),
      servingSize,
      basisUnit,
      per100: mapNutrients(match.foodNutrients),
      ingredientsRaw: splitIngredients(match.ingredients),
    };
    setCache(cacheKey, result);
    return result;
  } catch {
    return { ...EMPTY_USDA, ok: false };
  }
}
