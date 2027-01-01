import type { RadarPromptContext } from "@/lib/ai/prompts";
import type { RadarLLMOutput } from "@/lib/ai/radar";
import { normalizeUrlKey } from "@/lib/ai/urlKey";
import { normalizeText } from "@/lib/engine/normalize";

/**
 * Búsqueda de noticias SIN CLAVE (Bing News RSS) como respaldo del Radar web.
 * No es una API oficial con SLA: devuelve titulares reales con URL y fecha de
 * publicación; cualquier hallazgo debe citar una de esas URLs y esa fecha.
 * El LLM (si está disponible) solo selecciona y redacta; nunca inventa fuentes.
 */

export interface NewsCandidate {
  title: string;
  url: string;
  date: string; // YYYY-MM-DD (UTC, derivada de pubDate)
  source: string;
  snippet: string;
}

const SEARCH_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
const MAX_QUERIES = 3;
const MAX_CANDIDATES = 24;
const MAX_DETERMINISTIC_ITEMS = 5;

/** Tokens demasiado genéricos para identificar un producto por sí solos. */
const GENERIC_TOKENS = new Set([
  "granola", "cereal", "cereales", "bar", "bars", "barra", "barritas", "snack", "snacks", "drink", "bebida", "food", "foods",
  "alimento", "producto", "product", "natural", "organic", "organico", "organica", "integral", "original", "classic",
  "clasico", "flavor", "flavour", "sabor", "sabores", "extra", "pure", "puro", "pura", "light", "zero", "butter",
  "chocolate", "vanilla", "vainilla", "sugar", "azucar", "sweet", "dulce", "milk", "leche", "water", "agua", "coffee",
  "cafe", "tea", "te", "juice", "jugo", "oil", "aceite", "flour", "harina", "rice", "arroz", "pasta", "sauce", "salsa",
  "bread", "pan", "cookie", "cookies", "galleta", "galletas", "chips", "yogurt", "yogur", "cheese", "queso", "cream",
  "crema", "powder", "polvo", "mix", "mezcla", "con", "del", "las", "los", "por", "para", "with", "from", "that",
]);

export function decodeXmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function cleanText(raw: string | null | undefined, max: number): string {
  if (!raw) return "";
  const text = decodeXmlEntities(raw)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "news";
  }
}

/** Desenvuelve los enlaces apiclick de Bing News RSS y valida http(s). */
export function unwrapBingNewsLink(raw: string): string | null {
  const link = decodeXmlEntities(raw).trim();
  if (!link) return null;
  try {
    const u = new URL(link);
    if (/(^|\.)bing\.com$/i.test(u.hostname) && /apiclick/i.test(u.pathname)) {
      const target = u.searchParams.get("url");
      if (!target) return null;
      const t = new URL(target);
      return t.protocol === "http:" || t.protocol === "https:" ? t.toString() : null;
    }
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Parsea los <item> de un RSS de Bing News. Descarta items sin URL o fecha válida. */
export function parseBingRssItems(xml: string): NewsCandidate[] {
  const out: NewsCandidate[] = [];
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
  for (const block of blocks) {
    const pick = (tag: string): string | null => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return m ? m[1] : null;
    };
    const title = cleanText(pick("title"), 220);
    const url = unwrapBingNewsLink(pick("link") ?? "");
    const pub = pick("pubDate");
    const ms = pub ? Date.parse(decodeXmlEntities(pub).trim()) : NaN;
    if (!title || !url || !Number.isFinite(ms)) continue;
    out.push({
      title,
      url,
      date: new Date(ms).toISOString().slice(0, 10),
      source: cleanText(pick("News:Source") ?? pick("source"), 80) || safeHost(url),
      snippet: cleanText(pick("description"), 420),
    });
  }
  return out;
}

/** Consultas: producto/marca + hasta 2 ingredientes notables. */
export function buildNewsQueries(ctx: RadarPromptContext): string[] {
  const queries: string[] = [];
  const brand = (ctx.brand ?? "").trim();
  const name = (ctx.name ?? "").trim();
  const product = [brand, name].filter(Boolean).join(" ").trim();
  if (product) queries.push(product);
  for (const ing of ctx.restrictedCandidates) {
    const clean = ing.trim();
    if (clean) queries.push(`${clean} recall ban study`);
  }
  return [...new Set(queries.map((q) => q.replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, MAX_QUERIES);
}

export async function searchNewsCandidates(
  ctx: RadarPromptContext,
  timeoutMs: number,
): Promise<{ ok: boolean; candidates: NewsCandidate[] }> {
  const queries = buildNewsQueries(ctx);
  if (queries.length === 0) return { ok: true, candidates: [] };

  const results = await Promise.allSettled(
    queries.map(async (q): Promise<NewsCandidate[]> => {
      const url = `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=RSS&setmkt=en-US&setlang=en`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": SEARCH_UA,
          Accept: "application/rss+xml, application/xml;q=0.9, text/xml;q=0.8",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`rss_http_${res.status}`);
      return parseBingRssItems(await res.text());
    }),
  );

  const map = new Map<string, NewsCandidate>();
  let okCount = 0;
  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    okCount += 1;
    for (const c of r.value) {
      const key = normalizeUrlKey(c.url);
      if (!map.has(key)) map.set(key, c);
    }
  }
  const candidates = [...map.values()]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, MAX_CANDIDATES);
  return { ok: okCount > 0, candidates };
}

function tokensOf(input: string | null | undefined): string[] {
  if (!input) return [];
  return [
    ...new Set(
      normalizeText(input)
        .split(" ")
        .filter((t) => t.length >= 4 && !GENERIC_TOKENS.has(t) && !/^\d+$/.test(t)),
    ),
  ];
}

function tokenSet(input: string): Set<string> {
  return new Set(normalizeText(input).split(" ").filter(Boolean));
}

/**
 * Relevancia estricta para el respaldo determinista: exige marca, nombre
 * distintivo (si no hay marca) o un ingrediente notable en el titular/extracto.
 * Evita atribuir a este producto retiros de granolas de otras marcas.
 */
export function candidateMatchesContext(c: NewsCandidate, ctx: RadarPromptContext): boolean {
  const hay = tokenSet(`${c.title} ${c.snippet}`);
  const brandTokens = tokensOf(ctx.brand);
  if (brandTokens.some((t) => hay.has(t))) return true;

  const nameTokens = tokensOf(ctx.name).filter((t) => t.length >= 5);
  if (brandTokens.length === 0 && nameTokens.some((t) => hay.has(t))) return true;

  const ingredientTokens = [...new Set(ctx.restrictedCandidates.flatMap((i) => tokensOf(i)))].slice(0, 3);
  return ingredientTokens.some((t) => hay.has(t));
}

export type FallbackRadarCategory = "recall" | "ban" | "restriction" | "lab_test" | "study" | "lawsuit" | "news";

export function inferNewsCategory(text: string): FallbackRadarCategory {
  const t = normalizeText(text);
  if (/\b(recall\w*|withdraw\w*|retir\w*|recham\w*|recollement)\b/.test(t)) return "recall";
  if (/\b(ban|bans|banned|prohibit\w*|prohibi\w*|vetoed|veto)\b/.test(t)) return "ban";
  if (/\b(restrict\w*|restriccion\w*|limits?|limited)\b/.test(t)) return "restriction";
  if (/\b(lawsuit\w*|class action|sued|sues|demanda\w*)\b/.test(t)) return "lawsuit";
  if (/\b(lab tests?|laboratory tests?|pruebas? de laboratorio|analisis de laboratorio)\b/.test(t)) return "lab_test";
  if (/\b(study|studies|estudio\w*|research|investigacion\w*|trial\w*|ensayo\w*)\b/.test(t)) return "study";
  return "news";
}

/**
 * Respaldo determinista si el LLM no puede redactar: solo hechos del titular y
 * extracto RSS (mismo texto en ES/EN si la fuente está en un solo idioma).
 */
export function buildDeterministicRssOutput(candidates: NewsCandidate[], ctx: RadarPromptContext): RadarLLMOutput {
  const relevant = candidates.filter((c) => candidateMatchesContext(c, ctx)).slice(0, MAX_DETERMINISTIC_ITEMS);
  return {
    items: relevant.map((c) => {
      const category = inferNewsCategory(`${c.title} ${c.snippet}`);
      const negative = category === "recall" || category === "ban" || category === "restriction" || category === "lawsuit";
      const body = c.snippet || c.title;
      return {
        category,
        title: c.title,
        summary_es: body,
        summary_en: body,
        deep_dive_es: `${body} — Resultado de noticias de ${c.source} (${c.date}). Es un registro periodístico: consulta el enlace original para confirmar alcance y detalles.`,
        deep_dive_en: `${body} — News result from ${c.source} (${c.date}). This is a journalistic report: check the original link to confirm scope and details.`,
        sentiment: negative ? "negative" : "neutral",
        date: c.date,
        source_name: c.source,
        source_url: c.url,
      };
    }),
  };
}
