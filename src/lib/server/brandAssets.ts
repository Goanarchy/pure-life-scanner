/**
 * BrandAssets — Multi-source high-resolution brand logo resolver (keyless).
 * Priority:
 *  1. Wikidata (property P154 = logo image) -> Wikimedia Commons SVG/PNG.
 *  2. Verified manufacturer website domain -> Google S2 high-res (sz=256).
 * Bounded in-memory cache with 24h TTL. Never throws.
 */

export interface BrandLogoResult {
  url: string | null;
  source: "wikimedia" | "domain_icon" | "none";
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map<string, { at: number; value: BrandLogoResult }>();

function setCache(key: string, value: BrandLogoResult): void {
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

function cleanBrand(raw: string | null | undefined): string | null {
  if (!raw) return null;
  // Take first brand when comma-separated (e.g. "Turkey Hill, Kroger")
  const first = raw.split(/[;,|]/)[0]?.replace(/\s+/g, " ").trim() ?? "";
  if (first.length < 2 || first.length > 64) return null;
  return first;
}

function extractHostname(website: string | null | undefined): string | null {
  if (!website) return null;
  try {
    const withProto = /^https?:\/\//i.test(website) ? website : `https://${website.trim()}`;
    const u = new URL(withProto);
    const host = u.hostname.replace(/^www\./i, "").toLowerCase();
    if (!host.includes(".") || host.endsWith(".invalid") || host.endsWith(".example")) return null;
    return host;
  } catch {
    return null;
  }
}

function makeSignal(timeoutMs: number, clientSignal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (clientSignal && typeof AbortSignal.any === "function") {
    return AbortSignal.any([clientSignal, timeout]);
  }
  return timeout;
}

/**
 * Queries Wikidata for a brand entity and returns its Wikimedia Commons logo (P154)
 * when available — yields ultra-crisp official SVG/PNG logos for global brands.
 */
async function resolveWikidataLogo(
  brand: string,
  timeoutMs: number,
  clientSignal?: AbortSignal,
): Promise<string | null> {
  try {
    const searchUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(brand)}&language=en&limit=4&format=json`;
    const sRes = await fetch(searchUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "PureLifeScanner/2.0 (brand logo lookup)",
      },
      signal: makeSignal(timeoutMs, clientSignal),
    });
    if (!sRes.ok) return null;
    const sData = (await sRes.json().catch(() => null)) as {
      search?: { id?: string; label?: string; description?: string }[];
    } | null;

    const candidates = sData?.search ?? [];
    if (candidates.length === 0) return null;

    // Prefer brand/company/food/beverage descriptions
    const scored = [...candidates].sort((a, b) => {
      const score = (c: { description?: string }) => {
        const d = (c.description ?? "").toLowerCase();
        let pts = 0;
        if (/brand|company|corporation|food|beverage|drink|dairy|cereal|snack|manufacturer|subsidiary|soft drink|soda|tea|coffee|chocolate|brewery|bakery/.test(d)) pts += 5;
        if (/film|movie|song|album|person|politician|village|city|municipality|football/.test(d)) pts -= 6;
        return pts;
      };
      return score(b) - score(a);
    });

    const ids = scored
      .map((c) => c.id)
      .filter((id): id is string => Boolean(id))
      .slice(0, 3);
    if (ids.length === 0) return null;

    const entUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids.join("|")}&props=claims&format=json`;
    const eRes = await fetch(entUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "PureLifeScanner/2.0 (brand logo lookup)",
      },
      signal: makeSignal(timeoutMs, clientSignal),
    });
    if (!eRes.ok) return null;
    const eData = (await eRes.json().catch(() => null)) as {
      entities?: Record<
        string,
        { claims?: { P154?: { mainsnak?: { datavalue?: { value?: string } } }[] } }
      >;
    } | null;

    for (const id of ids) {
      const fileName = eData?.entities?.[id]?.claims?.P154?.[0]?.mainsnak?.datavalue?.value;
      if (fileName && typeof fileName === "string") {
        // Wikimedia Special:FilePath redirects directly to the real SVG/PNG CDN URL
        return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(fileName)}?width=400`;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/** Resolves a crisp brand logo URL using Wikidata/Wikimedia + domain icon fallback. */
export async function resolveBrandLogo(
  opts: { brand?: string | null; website?: string | null },
  timeoutMs = 2800,
  clientSignal?: AbortSignal,
): Promise<BrandLogoResult> {
  const brand = cleanBrand(opts.brand);
  const host = extractHostname(opts.website);
  if (!brand && !host) return { url: null, source: "none" };

  const key = `${brand?.toLowerCase() ?? ""}|${host ?? ""}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

  // 1. Official Wikimedia vector/PNG logo via Wikidata P154
  if (brand) {
    const wikiUrl = await resolveWikidataLogo(brand, timeoutMs, clientSignal);
    if (wikiUrl) {
      const res: BrandLogoResult = { url: wikiUrl, source: "wikimedia" };
      setCache(key, res);
      return res;
    }
  }

  // 2. High-res domain logo via Google S2 (only when we have a real verified host)
  if (host) {
    const s2Url = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=256`;
    const res: BrandLogoResult = { url: s2Url, source: "domain_icon" };
    setCache(key, res);
    return res;
  }

  const none: BrandLogoResult = { url: null, source: "none" };
  setCache(key, none);
  return none;
}
