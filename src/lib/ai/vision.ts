import { VisualExtractionSchema, type VisualExtraction } from "@/lib/contracts/schemas";
import { getEnv } from "@/lib/server/env";
import { EXTRACTOR_SYSTEM_PROMPT, EXTRACTOR_USER_TEXT, getExtractorJsonSchema } from "./prompts";
import { extractJsonObject, formatZodError, truncate } from "./json";

export type ImageMime = "image/jpeg" | "image/png" | "image/webp";

export interface VisionImage {
  base64: string;
  mimeType: ImageMime;
}

export class VisionError extends Error {
  code: string;
  retryable: boolean;
  constructor(code: string, message: string, retryable = false) {
    super(message);
    this.name = "VisionError";
    this.code = code;
    this.retryable = retryable;
  }
}

function openAiContentToString(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part && typeof (part as { text?: unknown }).text === "string") {
          return (part as { text: string }).text;
        }
        return "";
      })
      .join("");
  }
  return "";
}

function geminiText(data: unknown): string {
  const d = data as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const parts = d.candidates?.[0]?.content?.parts ?? [];
  return parts.map((p) => p.text ?? "").join("");
}

function combineSignals(timeoutMs: number, clientSignal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!clientSignal) return timeout;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([clientSignal, timeout]);
  return timeout;
}

async function callOpenAiVision(image: VisionImage, clientSignal?: AbortSignal): Promise<VisualExtraction> {
  const env = getEnv();
  if (!env.openaiKey) throw new VisionError("VISION_NOT_CONFIGURED", "OPENAI_API_KEY no está configurada.", false);

  const schema = getExtractorJsonSchema();
  const dataUrl = `data:${image.mimeType};base64,${image.base64}`;
  const baseMessages: Record<string, unknown>[] = [
    { role: "system", content: EXTRACTOR_SYSTEM_PROMPT },
    {
      role: "user",
      content: [
        { type: "text", text: EXTRACTOR_USER_TEXT },
        { type: "image_url", image_url: { url: dataUrl, detail: "high" } },
      ],
    },
  ];

  let lastError = "";
  let lastRawText = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const messages = [...baseMessages];
    if (attempt > 0) {
      messages.push({ role: "assistant", content: lastRawText });
      messages.push({
        role: "user",
        content: `Your previous output failed schema validation: ${lastError}. Return ONLY the corrected JSON object; no markdown, no commentary.`,
      });
    }

    let res: Response;
    try {
      res = await fetch(`${env.openaiBaseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.openaiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: env.visionModel,
          messages,
          temperature: 0,
          response_format: {
            type: "json_schema",
            json_schema: { name: "visual_extraction", strict: true, schema },
          },
        }),
        signal: combineSignals(env.timeouts.vision, clientSignal),
      });
    } catch (err) {
      if (clientSignal?.aborted) throw new VisionError("ABORTED", "Análisis cancelado por el usuario.", false);
      const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      throw new VisionError(
        isTimeout ? "VISION_TIMEOUT" : "VISION_NETWORK_ERROR",
        isTimeout ? "El proveedor de visión no respondió a tiempo." : "No se pudo contactar al proveedor de visión.",
        true,
      );
    }

    if (!res.ok) {
      const body = truncate(await res.text().catch(() => ""));
      const retryable = res.status === 429 || res.status >= 500;
      throw new VisionError(`VISION_HTTP_${res.status}`, `Proveedor de visión respondió ${res.status}: ${body}`, retryable);
    }

    const data = (await res.json().catch(() => null)) as {
      choices?: { message?: { content?: unknown } }[];
    } | null;
    const content = data?.choices?.[0]?.message?.content;
    const text = openAiContentToString(content);
    lastRawText = text;

    let parsedJson: unknown;
    try {
      parsedJson = extractJsonObject(text);
    } catch {
      lastError = "response was not valid JSON";
      continue;
    }
    const parsed = VisualExtractionSchema.safeParse(parsedJson);
    if (parsed.success) return parsed.data;
    lastError = formatZodError(parsed.error);
  }

  throw new VisionError("EXTRACTION_INVALID", `La extracción visual no cumple el esquema tras 1 reintento (${lastError}).`, false);
}

/** Estados transitorios típicos del free tier (503 "high demand", 429): se reintenta una vez. */
const TRANSIENT_VISION_STATUSES = new Set([429, 502, 503, 504]);
const TRANSIENT_RETRY_DELAY_MS = 1000;

async function fetchVisionWithTransientRetry(
  url: string,
  init: Omit<RequestInit, "signal">,
  timeoutMs: number,
  clientSignal?: AbortSignal,
): Promise<Response> {
  const first = await fetch(url, { ...init, signal: combineSignals(timeoutMs, clientSignal) });
  if (!TRANSIENT_VISION_STATUSES.has(first.status)) return first;
  await first.text().catch(() => "");
  await new Promise((resolve) => setTimeout(resolve, TRANSIENT_RETRY_DELAY_MS));
  if (clientSignal?.aborted) throw new VisionError("ABORTED", "Análisis cancelado por el usuario.", false);
  return fetch(url, { ...init, signal: combineSignals(timeoutMs, clientSignal) });
}

async function callGeminiVision(image: VisionImage, clientSignal?: AbortSignal): Promise<VisualExtraction> {
  const env = getEnv();
  if (!env.geminiKey) throw new VisionError("VISION_NOT_CONFIGURED", "GEMINI_API_KEY no está configurada.", false);

  const baseContents: Record<string, unknown>[] = [
    {
      role: "user",
      parts: [{ text: EXTRACTOR_USER_TEXT }, { inline_data: { mime_type: image.mimeType, data: image.base64 } }],
    },
  ];

  let lastText = "";
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const contents = [...baseContents];
    if (attempt > 0) {
      contents.push({ role: "model", parts: [{ text: lastText }] });
      contents.push({
        role: "user",
        parts: [{ text: `Your previous output failed schema validation: ${lastError}. Return ONLY the corrected JSON object; no markdown, no commentary.` }],
      });
    }

    let res: Response;
    try {
      res = await fetchVisionWithTransientRetry(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiVisionModel)}:generateContent`,
        {
          method: "POST",
          // x-goog-api-key funciona con claves estándar y con las nuevas auth keys de AI Studio;
          // además evita que la clave quede expuesta en la URL.
          headers: { "Content-Type": "application/json", "x-goog-api-key": env.geminiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: EXTRACTOR_SYSTEM_PROMPT }] },
            contents,
            // Structured Outputs de Gemini: el esquema JSON real guía la decodificación.
            // Sin esto el modelo solo conoce el esquema por el prompt y suele desviarse.
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
              responseJsonSchema: getExtractorJsonSchema(),
            },
          }),
        },
        env.timeouts.vision,
        clientSignal,
      );
    } catch (err) {
      if (err instanceof VisionError) throw err;
      if (clientSignal?.aborted) throw new VisionError("ABORTED", "Análisis cancelado por el usuario.", false);
      const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      throw new VisionError(
        isTimeout ? "VISION_TIMEOUT" : "VISION_NETWORK_ERROR",
        isTimeout ? "El proveedor de visión no respondió a tiempo." : "No se pudo contactar al proveedor de visión.",
        true,
      );
    }

    if (!res.ok) {
      const body = truncate(await res.text().catch(() => ""));
      const retryable = res.status === 429 || res.status >= 500;
      throw new VisionError(`VISION_HTTP_${res.status}`, `Proveedor de visión respondió ${res.status}: ${body}`, retryable);
    }

    const data = await res.json().catch(() => null);
    const text = geminiText(data);
    lastText = text;

    let parsedJson: unknown;
    try {
      parsedJson = extractJsonObject(text);
    } catch {
      lastError = "response was not valid JSON";
      continue;
    }
    const parsed = VisualExtractionSchema.safeParse(parsedJson);
    if (parsed.success) return parsed.data;
    lastError = formatZodError(parsed.error);
  }

  throw new VisionError("EXTRACTION_INVALID", `La extracción visual no cumple el esquema tras 1 reintento (${lastError}).`, false);
}

/** Extrae la etiqueta de UNA imagen. Lanza VisionError con código estable. */
export async function extractLabel(image: VisionImage, clientSignal?: AbortSignal): Promise<VisualExtraction> {
  const provider = getEnv().visionProvider;
  if (!provider) {
    throw new VisionError(
      "VISION_NOT_CONFIGURED",
      "No hay proveedor de visión configurado. Define OPENAI_API_KEY o GEMINI_API_KEY en .env.local, o usa el modo demo.",
      false,
    );
  }
  return provider === "openai" ? callOpenAiVision(image, clientSignal) : callGeminiVision(image, clientSignal);
}
