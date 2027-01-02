/**
 * UPCitemdb — Read-only retail barcode lookup (free trial tier, keyless).
 * Complements Open Food Facts with commercial retail product photos, titles,
 * brand names, and categories when OFF misses or lacks an image.
 */

export interface UpcLookup {
  ok: boolean;
  found: boolean;
  barcode: string | null;
  brand: string | null;
  name: string | null;
  category: string | null;
  imageUrl: string | null;
  images: string[];
}

interface UpcOfferItem {
  ean?: string;
  upc?: string;
  title?: string;
  brand?: string;
  category?: string;
  images?: string[];
}

const EMPTY_UPC: UpcLookup = {
  ok: true,
  found: false,
  barcode: null,
  brand: null,
  name: null,
  category: null,
  imageUrl: null,
  images: [],
};

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 300;
const cache = new Map<string, { at: number; value: UpcLookup }>();

function setCache(key: string, value: UpcLookup): void {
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

function safeHttpsImages(urls: unknown): string[] {
  if (!Array.isArray(urls)) return [];
  const out: string[] = [];
  for (const raw of urls) {
    if (typeof raw !== "string") continue;
    try {
      const u = new URL(raw);
      if (u.protocol === "https:" || u.protocol === "http:") {
        out.push(u.toString());
      }
    } catch {
      // skip invalid URL
    }
    if (out.length >= 6) break;
  }
  return out;
}

/** Looks up a GTIN/UPC/EAN in UPCitemdb trial API. Never throws. */
export async function fetchUpcItemDb(
  barcode: string | null | undefined,
  timeoutMs = 3500,
  signal?: AbortSignal,
): Promise<UpcLookup> {
  const code = (barcode ?? "").replace(/\D/g, "");
  if (code.length < 8 || code.length > 14) return EMPTY_UPC;

  const hit = cache.get(code);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

  const timeout = AbortSignal.timeout(timeoutMs);
  const reqSignal =
    signal && typeof AbortSignal.any === "function"
      ? AbortSignal.any([signal, timeout])
      : timeout;

  try {
    const url = `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`;
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "PureLifeScanner/2.0 (product image fallback)",
      },
      signal: reqSignal,
    });

    if (res.status === 404 || res.status === 400) {
      const miss = { ...EMPTY_UPC, barcode: code };
      setCache(code, miss);
      return miss;
    }
    if (!res.ok) {
      return { ...EMPTY_UPC, ok: false, barcode: code };
    }

    const data = (await res.json().catch(() => null)) as {
      code?: string;
      items?: UpcOfferItem[];
    } | null;

    const item = data?.items?.[0];
    if (!item) {
      const miss = { ...EMPTY_UPC, barcode: code };
      setCache(code, miss);
      return miss;
    }

    const images = safeHttpsImages(item.images);
    // Prefer non-thumbnail HTTPS retail images
    const imageUrl =
      images.find((u) => u.startsWith("https://") && !/(_t\.|thumb|small|_s\.)/i.test(u)) ??
      images.find((u) => u.startsWith("https://")) ??
      images[0] ??
      null;

    const result: UpcLookup = {
      ok: true,
      found: Boolean(item.title || item.brand || imageUrl),
      barcode: code,
      brand: cleanStr(item.brand, 80),
      name: cleanStr(item.title, 140),
      category: cleanStr(item.category?.split(">").pop(), 80),
      imageUrl,
      images,
    };
    setCache(code, result);
    return result;
  } catch {
    return { ...EMPTY_UPC, ok: false, barcode: code };
  }
}
