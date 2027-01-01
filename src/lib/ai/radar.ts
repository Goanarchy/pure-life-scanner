import { z } from "zod";
import type { RawRadarItem, RadarCategory, RadarSentiment } from "@/lib/engine/radarTypes";
import { getEnv } from "@/lib/server/env";
import { RADAR_SYSTEM_PROMPT, buildRadarPrompt, type RadarPromptContext } from "./prompts";
import { extractJsonObject, formatZodError, truncate } from "./json";
import { normalizeUrlKey } from "./urlKey";
import {
  buildDeterministicRssOutput,
  searchNewsCandidates,
  type NewsCandidate,
} from "@/lib/server/newsSearch";

export { normalizeUrlKey } from "./urlKey";

const RadarLLMItemSchema = z.object({
  category: z.enum(["recall", "ban", "restriction", "lab_test", "study", "lawsuit", "news"]),
  title: z.string().min(1).max(300),
  summary_es: z.string().min(1).max(1200),
  summary_en: z.string().min(1).max(1200),
  deep_dive_es: z.string().min(1).max(2000),
  deep_dive_en: z.string().min(1).max(2000),
  sentiment: z.enum(["positive", "neutral", "negative", "mixed"]),
  date: z.string().regex(/^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$/),
  source_name: z.string().min(1).max(200),
  source_url: z.string().url(),
});
export const RadarLLMOutputSchema = z.object({ items: z.array(RadarLLMItemSchema).max(12) });
export type RadarLLMOutput = z.infer<typeof RadarLLMOutputSchema>;

export type RadarWebSource = "grounding" | "news_rss" | "none";

export interface WebRadarResult {
  ok: boolean;
  items: RawRadarItem[];
  citations: string[];
  dropped: number;
  error?: string;
  /** De dónde salió la búsqueda web: grounding con IA, respaldo RSS sin clave o ninguna. */
  source?: RadarWebSource;
}

/**
 * Verifica cada hallazgo contra las citas reales de la búsqueda web: si la URL
 * no está respaldada por una cita, el hallazgo se descarta. Exportada para tests.
 */
export function finalizeRadarOutput(
  parsed: RadarLLMOutput,
  citationMap: Map<string, string>,
): WebRadarResult {
  const citations = [...new Set(citationMap.values())];
  let dropped = 0;
  const items: RawRadarItem[] = [];

  for (const it of parsed.items) {
    const key = normalizeUrlKey(it.source_url);
    const verifiedUrl = citationMap.get(key);
    if (!verifiedUrl) {
      dropped += 1;
      continue; // URL no presente en las citas de la herramienta: se descarta.
    }
    items.push({
      category: it.category as RadarCategory,
      sentiment: it.sentiment as RadarSentiment,
      date: it.date,
      sourceName: it.source_name,
      sourceUrl: verifiedUrl,
      matchLevel: it.category === "recall" ? "possible" : "not_applicable",
      curated: false,
      text: {
        es: { title: it.title, summary: it.summary_es, deepDive: it.deep_dive_es },
        en: { title: it.title, summary: it.summary_en, deepDive: it.deep_dive_en },
      },
    });
  }

  return { ok: true, items: items.slice(0, 8), citations, dropped };
}

async function callOpenAiRadar(prompt: string, timeoutMs: number): Promise<WebRadarResult> {
  const env = getEnv();
  let res: Response;
  try {
    res = await fetch(`${env.openaiBaseUrl}/responses`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.openaiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: env.radarModel,
        tools: [{ type: "web_search" }],
        input: [
          { role: "system", content: RADAR_SYSTEM_PROMPT },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return { ok: false, items: [], citations: [], dropped: 0, error: isTimeout ? "radar_timeout" : "radar_network_error" };
  }

  if (!res.ok) {
    const body = truncate(await res.text().catch(() => ""));
    return { ok: false, items: [], citations: [], dropped: 0, error: `radar_http_${res.status}: ${body}` };
  }

  const data = (await res.json().catch(() => null)) as {
    output_text?: string;
    output?: {
      type?: string;
      action?: { sources?: { url?: string }[] };
      content?: {
        type?: string;
        text?: string;
        annotations?: { type?: string; url?: string; url_citation?: { url?: string } }[];
      }[];
    }[];
  } | null;
  if (!data) return { ok: false, items: [], citations: [], dropped: 0, error: "radar_invalid_json" };

  let text = "";
  const citationMap = new Map<string, string>();
  const addCitation = (url: string | undefined) => {
    if (!url) return;
    try {
      const u = new URL(url);
      if (u.protocol !== "http:" && u.protocol !== "https:") return;
      citationMap.set(normalizeUrlKey(url), url);
    } catch {
      // URL inválida: se ignora.
    }
  };

  for (const item of data.output ?? []) {
    if (item.type === "web_search_call") {
      for (const s of item.action?.sources ?? []) addCitation(s.url);
    }
    if (item.type === "message") {
      for (const c of item.content ?? []) {
        if (typeof c.text === "string") text += c.text;
        for (const a of c.annotations ?? []) {
          if (a.type === "url_citation" || a.type === "citation") addCitation(a.url ?? a.url_citation?.url);
        }
      }
    }
  }
  if (!text && typeof data.output_text === "string") text = data.output_text;

  if (citationMap.size === 0) {
    // Sin citas no hay forma de verificar: si el modelo devolvió ítems, se descartan todos.
    return { ok: true, items: [], citations: [], dropped: 0, error: "radar_no_citations" };
  }

  let parsedJson: unknown;
  try {
    parsedJson = extractJsonObject(text);
  } catch {
    return { ok: false, items: [], citations: [...citationMap.values()], dropped: 0, error: "radar_unparseable" };
  }
  const parsed = RadarLLMOutputSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return { ok: false, items: [], citations: [...citationMap.values()], dropped: 0, error: `radar_schema: ${formatZodError(parsed.error)}` };
  }
  return finalizeRadarOutput(parsed.data, citationMap);
}

async function callGeminiRadar(prompt: string, timeoutMs: number): Promise<WebRadarResult> {
  const env = getEnv();
  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiRadarModel)}:generateContent`,
      {
        method: "POST",
        // x-goog-api-key funciona con claves estándar y auth keys; nunca se envía la clave en la URL.
        headers: { "Content-Type": "application/json", "x-goog-api-key": env.geminiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: RADAR_SYSTEM_PROMPT }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          tools: [{ google_search: {} }],
          generationConfig: { temperature: 0 },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return { ok: false, items: [], citations: [], dropped: 0, error: isTimeout ? "radar_timeout" : "radar_network_error" };
  }

  if (!res.ok) {
    const body = truncate(await res.text().catch(() => ""));
    return { ok: false, items: [], citations: [], dropped: 0, error: `radar_http_${res.status}: ${body}` };
  }

  const data = (await res.json().catch(() => null)) as {
    candidates?: {
      content?: { parts?: { text?: string }[] };
      groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[] };
    }[];
  } | null;
  if (!data) return { ok: false, items: [], citations: [], dropped: 0, error: "radar_invalid_json" };

  const cand = data.candidates?.[0];
  const text = (cand?.content?.parts ?? []).map((p) => p.text ?? "").join("");
  const citationMap = new Map<string, string>();
  for (const chunk of cand?.groundingMetadata?.groundingChunks ?? []) {
    const uri = chunk.web?.uri;
    if (!uri) continue;
    try {
      const u = new URL(uri);
      if (u.protocol === "http:" || u.protocol === "https:") citationMap.set(normalizeUrlKey(uri), uri);
    } catch {
      // ignore
    }
  }

  if (citationMap.size === 0) {
    return { ok: true, items: [], citations: [], dropped: 0, error: "radar_no_citations" };
  }

  let parsedJson: unknown;
  try {
    parsedJson = extractJsonObject(text);
  } catch {
    return { ok: false, items: [], citations: [...citationMap.values()], dropped: 0, error: "radar_unparseable" };
  }
  const parsed = RadarLLMOutputSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return { ok: false, items: [], citations: [...citationMap.values()], dropped: 0, error: `radar_schema: ${formatZodError(parsed.error)}` };
  }
  return finalizeRadarOutput(parsed.data, citationMap);
}

/* ------------------------------------------------------------------ */
/*  Respaldo web SIN CLAVE: Bing News RSS + verificación estricta      */
/* ------------------------------------------------------------------ */

const RSS_RADAR_SYSTEM_PROMPT =
  "You are Pure Life Scanner's Radar editor. You receive REAL news-search results (RSS) for a packaged product and return only JSON. You never invent URLs or dates: every item must copy a URL and a date from the provided candidates. You write concise bilingual (Spanish/English) summaries with no medical or purchase advice.";

/** JSON Schema para Structured Outputs del formateador RSS (mismos campos que RadarLLMOutputSchema). */
const RSS_RADAR_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "category",
          "title",
          "summary_es",
          "summary_en",
          "deep_dive_es",
          "deep_dive_en",
          "sentiment",
          "date",
          "source_name",
          "source_url",
        ],
        properties: {
          category: { type: "string", enum: ["recall", "ban", "restriction", "lab_test", "study", "lawsuit", "news"] },
          title: { type: "string" },
          summary_es: { type: "string" },
          summary_en: { type: "string" },
          deep_dive_es: { type: "string" },
          deep_dive_en: { type: "string" },
          sentiment: { type: "string", enum: ["positive", "neutral", "negative", "mixed"] },
          date: { type: "string" },
          source_name: { type: "string" },
          source_url: { type: "string" },
        },
      },
    },
  },
};

function buildRssFormatPrompt(ctx: RadarPromptContext, candidates: NewsCandidate[]): string {
  const productLines = [
    ctx.brand ? `Brand: ${ctx.brand}` : null,
    ctx.name ? `Product: ${ctx.name}` : null,
    ctx.variant ? `Variant: ${ctx.variant}` : null,
    ctx.category ? `Category: ${ctx.category}` : null,
    ctx.restrictedCandidates.length > 0 ? `Notable ingredients: ${ctx.restrictedCandidates.join(", ")}` : null,
  ].filter(Boolean);
  const list = candidates.map((c) => ({ title: c.title, url: c.url, date: c.date, source: c.source, snippet: c.snippet }));
  return `Today is ${ctx.today} (UTC). Below are REAL items returned by a news RSS search for this product/brand/ingredients.

PRODUCT
${productLines.join("\n")}

CANDIDATE NEWS ITEMS (only these URLs and dates are allowed)
${JSON.stringify(list)}

TASK
Select up to 6 candidates that are genuinely relevant to THIS product, brand, or one of its notable ingredients (recalls, bans, restrictions, lawsuits, lab tests, studies, recent news). Exclude generic items about other brands' products that do not mention this brand, product, or a notable ingredient. If none are relevant return {"items":[]}.

HARD RULES
- category: "recall" for recalls/withdrawals, "ban" only for legal bans, "restriction" for official restrictions/limits, "lawsuit" for lawsuits/class actions, "lab_test" for lab tests, "study" for peer-reviewed or regulatory studies, "news" otherwise. A warning label or a debated additive is not a ban.
- source_url MUST be copied exactly from the candidate's url. Never invent or modify a URL.
- date MUST be copied exactly from the candidate's date (YYYY-MM-DD). Never invent a date.
- source_name: the candidate's source.
- title: concise factual headline (max ~110 chars) based only on the candidate.
- summary_es / summary_en: 1-2 sentences each with the same facts.
- deep_dive_es / deep_dive_en: 2-4 sentences with context from the candidate and a note that it is a news report to verify in the original source; do not claim the recall covers this exact product unless the candidate says so.
- Spanish and English versions must carry the same facts. No medical, nutrition or purchase advice.
- sentiment: negative for recalls/bans/restrictions/lawsuits, neutral for neutral studies/news, positive only if clearly positive.
- Return ONLY JSON: {"items":[...]}.`;
}

function geminiText(data: unknown): string {
  const d = data as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const parts = d.candidates?.[0]?.content?.parts ?? [];
  return parts.map((p) => p.text ?? "").join("");
}

function parseRssLlmText(text: string): { ok: boolean; parsed?: RadarLLMOutput; error?: string } {
  try {
    const parsed = RadarLLMOutputSchema.safeParse(extractJsonObject(text));
    if (parsed.success) return { ok: true, parsed: parsed.data };
    return { ok: false, error: `formatter_schema: ${formatZodError(parsed.error)}` };
  } catch {
    return { ok: false, error: "formatter_unparseable" };
  }
}

/** Pide al proveedor de IA configurado que seleccione y redacte los candidatos RSS (sin herramientas web). */
async function formatNewsCandidatesWithLlm(
  ctx: RadarPromptContext,
  candidates: NewsCandidate[],
): Promise<{ ok: boolean; parsed?: RadarLLMOutput; error?: string }> {
  const env = getEnv();
  const prompt = buildRssFormatPrompt(ctx, candidates);
  const timeoutMs = Math.min(env.timeouts.radar, 12000);

  if (env.radarProvider === "openai") {
    if (!env.openaiKey) return { ok: false, error: "formatter_not_configured" };
    try {
      const res = await fetch(`${env.openaiBaseUrl}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.openaiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: env.radarModel,
          temperature: 0,
          messages: [
            { role: "system", content: RSS_RADAR_SYSTEM_PROMPT },
            { role: "user", content: prompt },
          ],
          response_format: {
            type: "json_schema",
            json_schema: { name: "radar_news_items", strict: true, schema: RSS_RADAR_JSON_SCHEMA },
          },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return { ok: false, error: `formatter_http_${res.status}` };
      const data = (await res.json().catch(() => null)) as {
        choices?: { message?: { content?: unknown } }[];
      } | null;
      const content = data?.choices?.[0]?.message?.content;
      let text = "";
      if (typeof content === "string") text = content;
      else if (Array.isArray(content)) {
        text = content
          .map((p) => (p && typeof p === "object" && "text" in p && typeof (p as { text?: unknown }).text === "string" ? (p as { text: string }).text : ""))
          .join("");
      }
      return parseRssLlmText(text);
    } catch (err) {
      const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      return { ok: false, error: isTimeout ? "formatter_timeout" : "formatter_network_error" };
    }
  }

  if (env.radarProvider === "gemini") {
    if (!env.geminiKey) return { ok: false, error: "formatter_not_configured" };
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiRadarModel)}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": env.geminiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: RSS_RADAR_SYSTEM_PROMPT }] },
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
              responseJsonSchema: RSS_RADAR_JSON_SCHEMA,
            },
          }),
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
      if (!res.ok) return { ok: false, error: `formatter_http_${res.status}` };
      const data = await res.json().catch(() => null);
      return parseRssLlmText(geminiText(data));
    } catch (err) {
      const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      return { ok: false, error: isTimeout ? "formatter_timeout" : "formatter_network_error" };
    }
  }

  return { ok: false, error: "formatter_not_configured" };
}

async function runRssRadar(ctx: RadarPromptContext): Promise<WebRadarResult> {
  const env = getEnv();
  const search = await searchNewsCandidates(ctx, env.timeouts.lookup);
  if (!search.ok) {
    return { ok: false, items: [], citations: [], dropped: 0, error: "rss_search_failed", source: "none" };
  }
  const citationMap = new Map(search.candidates.map((c) => [normalizeUrlKey(c.url), c.url]));
  if (search.candidates.length === 0) {
    return { ok: true, items: [], citations: [], dropped: 0, source: "news_rss" };
  }

  const byKey = new Map(search.candidates.map((c) => [normalizeUrlKey(c.url), c]));
  const formatted = await formatNewsCandidatesWithLlm(ctx, search.candidates);
  let formatterError: string | undefined;
  let parsed: RadarLLMOutput;
  if (formatted.ok && formatted.parsed) {
    parsed = formatted.parsed;
  } else {
    formatterError = formatted.error;
    parsed = buildDeterministicRssOutput(search.candidates, ctx);
  }

  // Verificación estricta: URL debe existir entre las candidatas RSS; la fecha y
  // la fuente se toman SIEMPRE de la candidata (el LLM no puede inventarlas).
  let dropped = 0;
  const verified: RadarLLMOutput["items"] = [];
  for (const it of parsed.items) {
    const c = byKey.get(normalizeUrlKey(it.source_url));
    if (!c) {
      dropped += 1;
      continue;
    }
    verified.push({ ...it, source_url: c.url, date: c.date, source_name: c.source || it.source_name });
  }
  const fin = finalizeRadarOutput({ items: verified }, citationMap);
  return {
    ...fin,
    source: "news_rss",
    dropped: fin.dropped + dropped,
    error: formatterError ? `rss_${formatterError}` : undefined,
  };
}

const GROUNDING_COOLDOWN_MS = 30 * 60 * 1000;
let groundingDisabledUntil = 0;

function isGroundingUnavailableError(error: string | undefined): boolean {
  if (!error) return false;
  return /^radar_http_(400|403|404)\b/.test(error);
}

/**
 * Radar web: intenta primero el grounding del proveedor (requiere plan de pago
 * en Gemini 3.x) y, si falla o no está configurado, usa el respaldo RSS sin
 * clave. Incluye circuit-breaker de 30 min cuando el plan no soporta grounding.
 * Devuelve ok:false solo si ambas vías fallan (nunca lanza).
 */
export async function runWebRadar(ctx: RadarPromptContext): Promise<WebRadarResult> {
  const env = getEnv();
  let grounded: WebRadarResult | null = null;
  if (env.radarProvider && Date.now() >= groundingDisabledUntil) {
    const prompt = buildRadarPrompt(ctx);
    grounded =
      env.radarProvider === "openai"
        ? await callOpenAiRadar(prompt, env.timeouts.radar)
        : await callGeminiRadar(prompt, env.timeouts.radar);
    grounded.source = "grounding";
    if (grounded.ok && grounded.error !== "radar_no_citations") return grounded;
    if (!grounded.ok && isGroundingUnavailableError(grounded.error)) {
      groundingDisabledUntil = Date.now() + GROUNDING_COOLDOWN_MS;
    }
  }

  const rss = await runRssRadar(ctx);
  if (rss.ok) return rss;
  if (grounded) return grounded;
  return { ok: false, items: [], citations: [], dropped: 0, error: rss.error ?? "radar_not_configured", source: "none" };
}
