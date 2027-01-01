import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extractLabel, VisionError } from "@/lib/ai/vision";
import { runWebRadar } from "@/lib/ai/radar";

const ENV_KEYS = [
  "GEMINI_API_KEY",
  "AI_PROVIDER",
  "OPENAI_API_KEY",
  "GEMINI_VISION_MODEL",
  "GEMINI_RADAR_MODEL",
  "GEMINI_RADAR_TIMEOUT_MS",
  "RADAR_TIMEOUT_MS",
] as const;

describe("transporte Gemini (Free Tier)", () => {
  const saved = new Map<string, string | undefined>();
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    for (const k of ENV_KEYS) saved.set(k, process.env[k]);
    process.env.GEMINI_API_KEY = "clave-secreta-de-prueba";
    process.env.AI_PROVIDER = "gemini";
    delete process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_VISION_MODEL;
    delete process.env.GEMINI_RADAR_MODEL;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    for (const k of ENV_KEYS) {
      const v = saved.get(k);
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    vi.restoreAllMocks();
  });

  it("visión: usa gemini-3.5-flash-lite por defecto y envía la clave en x-goog-api-key, no en la URL", async () => {
    const mock = vi.fn(async () => new Response("upstream caído", { status: 500 }));
    globalThis.fetch = mock as unknown as typeof fetch;

    await expect(extractLabel({ base64: "AAAA", mimeType: "image/jpeg" })).rejects.toMatchObject({
      name: "VisionError",
      code: "VISION_HTTP_500",
      retryable: true,
    });
    await expect(extractLabel({ base64: "AAAA", mimeType: "image/jpeg" })).rejects.toBeInstanceOf(VisionError);

    expect(mock).toHaveBeenCalled();
    const [url, init] = mock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
    );
    expect(url).not.toContain("clave-secreta-de-prueba");
    expect(url).not.toContain("?key=");
    const headers = init.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("clave-secreta-de-prueba");
    expect(headers["Content-Type"]).toBe("application/json");
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    const genConfig = body.generationConfig as Record<string, unknown>;
    expect(genConfig).toMatchObject({ temperature: 0, responseMimeType: "application/json" });
    // Structured Outputs: se envía el JSON Schema real del extractor, sin $schema/$id.
    const responseSchema = genConfig.responseJsonSchema as Record<string, unknown>;
    expect(responseSchema).toBeTruthy();
    expect(responseSchema.$schema).toBeUndefined();
    expect(responseSchema.$id).toBeUndefined();
    expect(responseSchema.required).toEqual(
      expect.arrayContaining(["scan_quality", "product_identity", "label_radiography", "nutrition_label", "ingredients_raw"]),
    );
    const props = responseSchema.properties as Record<string, unknown>;
    expect(props.nutrition_label).toBeTruthy();
  });

  it("visión: reintenta una vez ante 503 transitorio (high demand) y luego propaga el error real", async () => {
    const mock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"error":{"code":503,"status":"UNAVAILABLE"}}', { status: 503 }))
      .mockResolvedValueOnce(new Response("sigue caído", { status: 500 }));
    globalThis.fetch = mock as unknown as typeof fetch;

    await expect(extractLabel({ base64: "AAAA", mimeType: "image/jpeg" })).rejects.toMatchObject({
      name: "VisionError",
      code: "VISION_HTTP_500",
      retryable: true,
    });
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it("radar: intenta primero grounding con gemini-3.5-flash-lite y clave en cabecera; si falla, usa el respaldo RSS", async () => {
    const mock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) return new Response("sin cuota", { status: 429 });
      if (url.includes("bing.com/news/search")) {
        return new Response('<?xml version="1.0"?><rss><channel></channel></rss>', {
          status: 200,
          headers: { "Content-Type": "application/xml" },
        });
      }
      throw new Error("URL inesperada: " + url);
    });
    globalThis.fetch = mock as unknown as typeof fetch;

    const res = await runWebRadar({
      brand: "Andes Harvest",
      name: "Granola Integral",
      variant: null,
      category: null,
      barcode: null,
      ingredients: ["avena integral", "azúcar"],
      restrictedCandidates: ["azúcar"],
      today: "2026-12-31",
    });

    expect(res.ok).toBe(true);
    expect(res.source).toBe("news_rss");
    expect(res.items).toEqual([]);
    const urls = mock.mock.calls.map((c) => String(c[0]));
    // 1) grounding Gemini, 2) RSS del producto, 3) RSS del ingrediente notable
    expect(urls).toHaveLength(3);

    const [url, init] = mock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
    );
    expect(url).not.toContain("?key=");
    const headers = init.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("clave-secreta-de-prueba");
    const body = JSON.parse(String(init.body)) as { tools?: unknown[] };
    expect(body.tools).toEqual([{ google_search: {} }]);

    expect(urls[1]).toContain("bing.com/news/search");
    expect(urls[1]).toContain("Andes%20Harvest");
    expect(urls[2]).toContain("az%C3%BAcar");
  });

  it("respeta overrides de modelo por entorno", async () => {
    process.env.GEMINI_VISION_MODEL = "gemini-3.8-flash";
    process.env.GEMINI_RADAR_MODEL = "gemini-personalizado";
    const mock = vi.fn(async () => new Response("error", { status: 500 }));
    globalThis.fetch = mock as unknown as typeof fetch;

    await extractLabel({ base64: "AAAA", mimeType: "image/png" }).catch(() => undefined);
    await runWebRadar({
      brand: null,
      name: "Producto",
      variant: null,
      category: null,
      barcode: null,
      ingredients: [],
      restrictedCandidates: [],
      today: "2026-12-31",
    });

    const urls = mock.mock.calls.map((c) => (c as unknown as [string])[0]);
    expect(urls[0]).toContain("/models/gemini-3.8-flash:generateContent");
    expect(urls[1]).toContain("/models/gemini-personalizado:generateContent");
  });
});
