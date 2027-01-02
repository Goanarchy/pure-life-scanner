/**
 * Open Food Facts — robust read-only client.
 * - v2 product lookup by barcode (with `fields`) against world + optional country endpoints.
 * - text search fallback (cgi/search.pl) for cases where barcode is missing/unreadable.
 * - in-memory cache with TTL.
 * - retries on 429/503/network errors.
 */

import { emptyNutrientPanel, type NutrientPanel } from "@/lib/contracts/schemas";

export interface OffLookup {
  ok: boolean;
  found: boolean;
  barcode: string | null;
  brand: string | null;
  name: string | null;
  category: string | null;
  netContent: string | null;
  imageUrl: string | null;
  servingSize?: string | null;
  basisUnit?: "g" | "ml" | "unknown";
  per100?: NutrientPanel | null;
  ingredientsRaw?: string[];
  source: "barcode" | "search" | null;
}

export interface OffNutrimentsRaw {
  "energy-kcal_100g"?: number;
  "energy-kj_100g"?: number;
  fat_100g?: number;
  "saturated-fat_100g"?: number;
  "trans-fat_100g"?: number;
  cholesterol_100g?: number;
  sodium_100g?: number;
  salt_100g?: number;
  carbohydrates_100g?: number;
  fiber_100g?: number;
  sugars_100g?: number;
  "added-sugars_100g"?: number;
  proteins_100g?: number;
  "vitamin-d_100g"?: number;
  calcium_100g?: number;
  iron_100g?: number;
  potassium_100g?: number;
  [key: string]: unknown;
}

export interface OffProductRaw {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  product_name_es?: string;
  generic_name?: string;
  brands?: string;
  categories?: string;
  categories_tags?: string[];
  quantity?: string;
  serving_size?: string;
  ingredients_text?: string;
  ingredients_text_en?: string;
  ingredients_text_es?: string;
  nutriments?: OffNutrimentsRaw;
  image_front_small_url?: string;
  image_front_url?: string;
  image_url?: string;
  [key: string]: unknown;
}

export interface OffSearchResult {
  products: OffProductRaw[];
  count: number;
  page: number;
  page_size: number;
  page_count: number;
}

export interface OffClientConfig {
  baseUrl: string;
  stagingAuth?: string;
  userAgent: string;
  cacheTtlMs: number;
  timeoutMs: number;
}

const EMPTY_LOOKUP: OffLookup = {
  ok: true,
  found: false,
  barcode: null,
  brand: null,
  name: null,
  category: null,
  netContent: null,
  imageUrl: null,
  source: null,
};

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

function cleanString(v: unknown, max = 140): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  if (!s) return null;
  const first = s.split(/[;,|]/)[0]?.trim() ?? "";
  if (!first) return null;
  return first.length > max ? first.slice(0, max).trim() : first;
}

function normalizeBarcode(v: string | null | undefined): string | null {
  const code = (v ?? "").replace(/\D/g, "");
  if (code.length < 8 || code.length > 14) return null;
  return code;
}

function barcodeVariants(code: string): string[] {
  const out = new Set<string>();
  out.add(code);
  // OFF sometimes stores UPC-A as 13 digits with leading 0 and vice versa
  if (code.length === 12) out.add("0" + code);
  if (code.length === 13 && code.startsWith("0")) out.add(code.slice(1));
  if (code.length === 8) out.add(code.padStart(13, "0")); // EAN-8
  return [...out];
}

function normText(v: string | null | undefined): string {
  return (v ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenSet(v: string): Set<string> {
  return new Set(normText(v).split(" ").filter((t) => t.length >= 2));
}

function scoreNameMatch(queryName: string | null, candidateName: string | null): number {
  const q = normText(queryName);
  const c = normText(candidateName);
  if (!q || !c) return 0;
  if (q === c) return 8;
  if (c.includes(q) || q.includes(c)) return 5;
  const qt = tokenSet(q);
  const ct = tokenSet(c);
  let overlap = 0;
  for (const t of qt) if (ct.has(t)) overlap++;
  if (overlap === 0) return 0;
  return overlap / Math.max(qt.size, 1) * 4;
}

const MAX_CACHE_ENTRIES = 500;

function setCacheBounded<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  const now = Date.now();
  if (cache.size >= MAX_CACHE_ENTRIES) {
    for (const [k, v] of cache) {
      if (v.expiresAt <= now) cache.delete(k);
    }
    while (cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }
  cache.set(key, { value, expiresAt: now + ttlMs });
}

export class OpenFoodFactsClient {
  private config: OffClientConfig;
  private productCache = new Map<string, CacheEntry<OffLookup>>();
  private searchCache = new Map<string, CacheEntry<OffLookup>>();

  constructor(config: OffClientConfig) {
    this.config = config;
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      "User-Agent": this.config.userAgent,
    };
    if (this.config.stagingAuth) headers.Authorization = this.config.stagingAuth;
    return headers;
  }

  private async fetchWithRetry<T>(url: string, options: RequestInit, attempt = 1): Promise<T | null> {
    const maxAttempts = 2;
    const baseDelayMs = 450;
    try {
      const res = await fetch(url, options);
      if (res.status === 404) return null;
      if ((res.status === 429 || res.status === 503) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, baseDelayMs * attempt));
        return this.fetchWithRetry<T>(url, options, attempt + 1);
      }
      if (!res.ok) throw new Error(`OFF HTTP ${res.status}`);
      return (await res.json()) as T;
    } catch (err) {
      if (attempt < maxAttempts && (err instanceof TypeError || (err instanceof Error && /OFF HTTP (429|503)/.test(err.message)))) {
        await new Promise((r) => setTimeout(r, baseDelayMs * attempt));
        return this.fetchWithRetry<T>(url, options, attempt + 1);
      }
      throw err;
    }
  }

  private productName(p: OffProductRaw): string | null {
    return cleanString(p.product_name) ?? cleanString(p.product_name_es) ?? cleanString(p.product_name_en) ?? cleanString(p.generic_name);
  }

  private numVal(v: unknown): number | null {
    const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  private mapNutriments(n: OffNutrimentsRaw | undefined): NutrientPanel | null {
    if (!n || typeof n !== "object") return null;
    const p = emptyNutrientPanel();
    let count = 0;
    const set = (k: keyof NutrientPanel, val: number | null) => {
      if (val !== null) { p[k] = val; count++; }
    };
    set("energy_kcal", this.numVal(n["energy-kcal_100g"]));
    set("energy_kj", this.numVal(n["energy-kj_100g"]));
    set("total_fat_g", this.numVal(n.fat_100g));
    set("saturated_fat_g", this.numVal(n["saturated-fat_100g"]));
    set("trans_fat_g", this.numVal(n["trans-fat_100g"]));
    const cholG = this.numVal(n.cholesterol_100g);
    set("cholesterol_mg", cholG !== null ? Math.round(cholG * 1000 * 10) / 10 : null);
    const sodG = this.numVal(n.sodium_100g);
    const saltG = this.numVal(n.salt_100g);
    set("sodium_mg", sodG !== null ? Math.round(sodG * 1000 * 10) / 10 : saltG !== null ? Math.round(saltG * 400 * 10) / 10 : null);
    set("salt_g", saltG);
    set("total_carbohydrate_g", this.numVal(n.carbohydrates_100g));
    set("dietary_fiber_g", this.numVal(n.fiber_100g));
    set("total_sugars_g", this.numVal(n.sugars_100g));
    set("added_sugars_g", this.numVal(n["added-sugars_100g"]));
    set("protein_g", this.numVal(n.proteins_100g));
    const vitD = this.numVal(n["vitamin-d_100g"]);
    set("vitamin_d_mcg", vitD !== null ? Math.round(vitD * 1e6 * 100) / 100 : null);
    const caG = this.numVal(n.calcium_100g);
    set("calcium_mg", caG !== null ? Math.round(caG * 1000 * 10) / 10 : null);
    const feG = this.numVal(n.iron_100g);
    set("iron_mg", feG !== null ? Math.round(feG * 1000 * 100) / 100 : null);
    const kG = this.numVal(n.potassium_100g);
    set("potassium_mg", kG !== null ? Math.round(kG * 1000 * 10) / 10 : null);
    return count > 0 ? p : null;
  }

  private splitIngredients(raw: string | null): string[] {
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
    return out.filter((s) => s.length >= 2 && s.length <= 160).slice(0, 60);
  }

  private mapProduct(p: OffProductRaw, source: "barcode" | "search"): OffLookup {
    const name = this.productName(p);
    const brand = cleanString(p.brands);
    const category = cleanString(p.categories) ?? cleanString(Array.isArray(p.categories_tags) ? p.categories_tags[0]?.replace(/^..:/, "").replace(/-/g, " ") : null);
    const netContent = cleanString(p.quantity, 60);
    const servingSize = cleanString(p.serving_size, 60);
    const imageUrl = cleanString(p.image_front_url, 500) ?? cleanString(p.image_front_small_url, 500) ?? cleanString(p.image_url, 500);
    const barcode = normalizeBarcode(typeof p.code === "string" ? p.code : null);
    const qtyLower = `${netContent ?? ""} ${servingSize ?? ""}`.toLowerCase();
    const basisUnit: "g" | "ml" | "unknown" = /\b(ml|fl\s*oz|l|liter|litre|cl)\b/.test(qtyLower) ? "ml" : "g";
    const ingText =
      (typeof p.ingredients_text === "string" && p.ingredients_text.trim()) ||
      (typeof p.ingredients_text_en === "string" && p.ingredients_text_en.trim()) ||
      (typeof p.ingredients_text_es === "string" && p.ingredients_text_es.trim()) ||
      null;
    const per100 = this.mapNutriments(p.nutriments);
    return {
      ok: true,
      found: Boolean(name || brand || barcode),
      barcode,
      brand,
      name,
      category,
      netContent,
      imageUrl,
      servingSize,
      basisUnit: per100 ? basisUnit : "unknown",
      per100,
      ingredientsRaw: this.splitIngredients(ingText),
      source,
    };
  }

  async getProduct(barcode: string | null | undefined): Promise<OffLookup> {
    const code = normalizeBarcode(barcode);
    if (!code) return EMPTY_LOOKUP;

    const cacheKey = `product:${code}`;
    const cached = this.productCache.get(cacheKey);
    const now = Date.now();
    if (cached && cached.expiresAt > now) return cached.value;

    const fields = "code,product_name,product_name_es,product_name_en,generic_name,brands,categories,categories_tags,quantity,serving_size,ingredients_text,ingredients_text_en,ingredients_text_es,nutriments,image_front_small_url,image_front_url,image_url";
    let last: OffLookup = { ...EMPTY_LOOKUP, barcode: code };
    for (const candidate of barcodeVariants(code)) {
      const url = `${this.config.baseUrl}/api/v2/product/${encodeURIComponent(candidate)}.json?fields=${encodeURIComponent(fields)}`;
      try {
        const data = await this.fetchWithRetry<{ status?: number; product?: OffProductRaw }>(url, {
          headers: this.getHeaders(),
          signal: AbortSignal.timeout(this.config.timeoutMs),
        });
        if (data && data.status === 1 && data.product) {
          const mapped = this.mapProduct(data.product, "barcode");
          const result = { ...mapped, barcode: mapped.barcode ?? candidate };
          setCacheBounded(this.productCache, cacheKey, result, this.config.cacheTtlMs);
          return result;
        }
        last = { ...EMPTY_LOOKUP, ok: true, found: false, barcode: candidate };
      } catch {
        last = { ...EMPTY_LOOKUP, ok: false, found: false, barcode: candidate };
      }
    }

    // No cachear fallos de red/HTTP transitorios durante toda la hora
    if (last.ok) {
      setCacheBounded(this.productCache, cacheKey, last, this.config.cacheTtlMs);
    }
    return last;
  }

  /**
   * Best-effort text search fallback (global). Used only when barcode is missing
   * or not found. Picks the best name/brand match; never invents data.
   */
  async searchByNameBrand(input: { name?: string | null; brand?: string | null; barcodeHint?: string | null }): Promise<OffLookup> {
    const name = cleanString(input.name, 80);
    const brand = cleanString(input.brand, 60);
    const q = [brand, name].filter(Boolean).join(" ").trim();
    if (q.length < 3) return EMPTY_LOOKUP;

    const cacheKey = `search:${normText(q)}`;
    const cached = this.searchCache.get(cacheKey);
    const now = Date.now();
    if (cached && cached.expiresAt > now) return cached.value;

    const params = new URLSearchParams({
      search_terms: q,
      search_simple: "1",
      action: "process",
      json: "1",
      page_size: "8",
      fields: "code,product_name,product_name_es,product_name_en,generic_name,brands,categories,categories_tags,quantity,image_front_small_url,image_front_url,image_url",
    });
    const url = `${this.config.baseUrl}/cgi/search.pl?${params.toString()}`;

    try {
      const data = await this.fetchWithRetry<{ products?: OffProductRaw[] }>(url, {
        headers: this.getHeaders(),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
      const products = Array.isArray(data?.products) ? data.products : [];
      let best: { score: number; p: OffProductRaw } | null = null;
      for (const p of products) {
        const candidateName = this.productName(p);
        const candidateBrand = cleanString(p.brands);
        const qBrand = normText(brand);
        const cBrand = normText(candidateBrand);
        let score = scoreNameMatch(name, candidateName);
        let brandMatched = false;
        if (qBrand && cBrand) {
          if (qBrand === cBrand || cBrand.includes(qBrand) || qBrand.includes(cBrand)) { score += 4; brandMatched = true; }
          else continue; // Nunca mezclar foto/datos de una marca distinta aunque el nombre genérico coincida.
        }
        if (!candidateName) score -= 1;
        const nameScore = scoreNameMatch(name, candidateName);
        if (name && nameScore < 2.5) score -= 1.5;
        // Avoid confusing products: require strong name match (without brand conflict), or name+brand match.
        const strongName = nameScore >= 4 && (!qBrand || brandMatched);
        const acceptable = (brandMatched && score >= 4.5 && nameScore >= 2.5) || strongName;
        if (!acceptable) continue;
        if (!best || score > best.score) best = { score, p };
      }

      let result: OffLookup = EMPTY_LOOKUP;
      if (best && best.score >= 4.5) {
        result = this.mapProduct(best.p, "search");
      }
      setCacheBounded(this.searchCache, cacheKey, result, this.config.cacheTtlMs);
      return result;
    } catch {
      return { ...EMPTY_LOOKUP, ok: false, found: false };
    }
  }

  clearCache(): void {
    this.productCache.clear();
    this.searchCache.clear();
  }
}

let clientInstance: OpenFoodFactsClient | null = null;

export function getOffClient(config?: OffClientConfig): OpenFoodFactsClient {
  if (!clientInstance) {
    if (!config) throw new Error("OpenFoodFactsClient requiere config en la primera llamada");
    clientInstance = new OpenFoodFactsClient(config);
  }
  (clientInstance as unknown as { config: OffClientConfig }).config = config ?? (clientInstance as unknown as { config: OffClientConfig }).config;
  return clientInstance;
}

export function resetOffClientForTest(): void {
  clientInstance = null;
}

export async function fetchOffProduct(
  barcode: string | null | undefined,
  timeoutMs: number,
  userAgent: string,
  extraConfig?: Partial<OffClientConfig>,
): Promise<OffLookup> {
  const client = getOffClient({
    baseUrl: extraConfig?.baseUrl ?? "https://world.openfoodfacts.org",
    stagingAuth: extraConfig?.stagingAuth,
    userAgent,
    cacheTtlMs: extraConfig?.cacheTtlMs ?? 3600000,
    timeoutMs: extraConfig?.timeoutMs ?? timeoutMs,
  });
  return client.getProduct(barcode);
}

export async function searchOffProductByNameBrand(
  input: { name?: string | null; brand?: string | null; barcodeHint?: string | null },
  timeoutMs: number,
  userAgent: string,
  extraConfig?: Partial<OffClientConfig>,
): Promise<OffLookup> {
  const client = getOffClient({
    baseUrl: extraConfig?.baseUrl ?? "https://world.openfoodfacts.org",
    stagingAuth: extraConfig?.stagingAuth,
    userAgent,
    cacheTtlMs: extraConfig?.cacheTtlMs ?? 3600000,
    timeoutMs: extraConfig?.timeoutMs ?? timeoutMs,
  });
  return client.searchByNameBrand(input);
}
