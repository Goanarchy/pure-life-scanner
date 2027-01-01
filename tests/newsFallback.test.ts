import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RadarPromptContext } from "@/lib/ai/prompts";
import { runWebRadar } from "@/lib/ai/radar";
import {
  buildDeterministicRssOutput,
  buildNewsQueries,
  candidateMatchesContext,
  decodeXmlEntities,
  inferNewsCategory,
  parseBingRssItems,
  unwrapBingNewsLink,
} from "@/lib/server/newsSearch";

const YAHOO_URL = "https://www.yahoo.com/news/kind-granola-recall.html";

const RSS_XML = `<?xml version="1.0" encoding="utf-8"?><rss xmlns:News="https://www.bing.com/news"><channel>
<item>
<title>KIND Granola Recall &#8212; FDA&#8217;s highest warning</title>
<link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;tid=abc&amp;url=${encodeURIComponent(YAHOO_URL)}&amp;c=123&amp;mkt=en-us</link>
<description>KIND&#8217;s voluntary granola recall covers &quot;Oats &amp; Honey&quot; due to a peanut risk.</description>
<pubDate>Wed, 02 Dec 2026 09:35:00 GMT</pubDate>
<News:Source>Yahoo</News:Source>
</item>
<item>
<title>Unrelated cereal news</title>
<link>https://example.org/unrelated</link>
<description>Some other brand.</description>
<pubDate>Mon, 30 Nov 2026 17:29:26 GMT</pubDate>
<News:Source>Example</News:Source>
</item>
<item>
<title>Sin fecha</title>
<link>https://example.org/no-date</link>
<description>No date.</description>
</item>
</channel></rss>`;

function ctx(overrides: Partial<RadarPromptContext> = {}): RadarPromptContext {
  return {
    brand: "KIND",
    name: "Granola Oats & Honey",
    variant: null,
    category: null,
    barcode: null,
    ingredients: ["oats", "honey", "peanuts"],
    restrictedCandidates: [],
    today: "2026-12-31",
    ...overrides,
  };
}

function geminiReply(text: string): Response {
  return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
}

describe("Bing News RSS sin clave: parseo y relevancia", () => {
  it("decodifica entidades XML y desenvuelve enlaces apiclick de Bing", () => {
    expect(decodeXmlEntities("FDA&#8217;s &quot;recall&quot; &amp; &lt;risk&gt;")).toBe('FDA’s "recall" & <risk>');
    expect(decodeXmlEntities("man&#237;")).toBe("maní");
    const wrapped = `http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;tid=x&amp;url=${encodeURIComponent(YAHOO_URL)}&amp;c=1`;
    expect(unwrapBingNewsLink(wrapped)).toBe(YAHOO_URL);
    expect(unwrapBingNewsLink("https://example.org/a?b=2")).toBe("https://example.org/a?b=2");
    expect(unwrapBingNewsLink("javascript:alert(1)")).toBeNull();
    expect(unwrapBingNewsLink("not a url")).toBeNull();
  });

  it("parsea items reales, descarta los que no tienen fecha o URL válida y deriva YYYY-MM-DD", () => {
    const items = parseBingRssItems(RSS_XML);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      title: "KIND Granola Recall — FDA’s highest warning",
      url: YAHOO_URL,
      date: "2026-12-02",
      source: "Yahoo",
      snippet: 'KIND’s voluntary granola recall covers "Oats & Honey" due to a peanut risk.',
    });
    expect(items[1]).toMatchObject({ url: "https://example.org/unrelated", date: "2026-11-30", source: "Example" });
  });

  it("construye consultas de producto + hasta 2 ingredientes notables, sin duplicados", () => {
    const q = buildNewsQueries(ctx({ restrictedCandidates: ["azúcar", "aspartamo", "BHA"] }));
    expect(q).toEqual(["KIND Granola Oats & Honey", "azúcar recall ban study", "aspartamo recall ban study"]);
    expect(buildNewsQueries(ctx({ brand: null, name: null, restrictedCandidates: [] }))).toEqual([]);
  });

  it("filtra relevancia estricta: no atribuye retiros de granolas de otras marcas", () => {
    const [kindItem, unrelated] = parseBingRssItems(RSS_XML);
    expect(candidateMatchesContext(kindItem, ctx({ brand: "Andes Harvest", name: "Granola Integral" }))).toBe(false);
    expect(candidateMatchesContext(unrelated, ctx({ brand: "Andes Harvest", name: "Granola Integral" }))).toBe(false);
    expect(candidateMatchesContext(kindItem, ctx({ brand: "Kind", name: "Granola" }))).toBe(true);
    // Sin marca: solo un token distintivo del nombre (no "granola" ni "integral").
    expect(candidateMatchesContext(unrelated, ctx({ brand: null, name: "Cereal" }))).toBe(false);
    // Ingrediente notable: sí es relevante aunque la marca no coincida.
    expect(
      candidateMatchesContext(kindItem, ctx({ brand: "Otra", name: "Producto", restrictedCandidates: ["peanut"] })),
    ).toBe(true);
  });

  it("infiere la categoría a partir del texto del titular/extracto", () => {
    expect(inferNewsCategory("KIND Granola Recall for undeclared peanuts")).toBe("recall");
    expect(inferNewsCategory("Retiran granola por presencia de maní")).toBe("recall");
    expect(inferNewsCategory("Country bans the additive in soft drinks")).toBe("ban");
    expect(inferNewsCategory("EFSA restricts use of the additive")).toBe("restriction");
    expect(inferNewsCategory("Class action lawsuit filed against the brand")).toBe("lawsuit");
    expect(inferNewsCategory("Consumer Reports lab test finds heavy metals")).toBe("lab_test");
    expect(inferNewsCategory("New study links the ingredient to inflammation")).toBe("study");
    expect(inferNewsCategory("Company opens a new factory in Spain")).toBe("news");
  });

  it("el respaldo determinista solo usa candidatos relevantes y conserva URL y fecha", () => {
    const out = buildDeterministicRssOutput(parseBingRssItems(RSS_XML), ctx());
    expect(out.items).toHaveLength(1);
    const item = out.items[0];
    expect(item.category).toBe("recall");
    expect(item.sentiment).toBe("negative");
    expect(item.date).toBe("2026-12-02");
    expect(item.source_url).toBe(YAHOO_URL);
    expect(item.source_name).toBe("Yahoo");
    expect(item.summary_es).toContain("peanut risk");
    expect(item.summary_en).toBe(item.summary_es);
    expect(item.deep_dive_es).toContain("Yahoo");
  });
});

describe("runWebRadar: grounding → respaldo RSS", () => {
  const ENV_KEYS = [
    "GEMINI_API_KEY",
    "OPENAI_API_KEY",
    "AI_PROVIDER",
    "GEMINI_VISION_MODEL",
    "GEMINI_RADAR_MODEL",
    "RADAR_TIMEOUT_MS",
  ] as const;
  const saved = new Map<string, string | undefined>();
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    for (const k of ENV_KEYS) saved.set(k, process.env[k]);
    process.env.GEMINI_API_KEY = "clave-secreta-de-prueba";
    process.env.AI_PROVIDER = "gemini";
    delete process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_RADAR_MODEL;
    delete process.env.RADAR_TIMEOUT_MS;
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

  it("si el grounding da 429, redacta con Gemini desde RSS y verifica URL/fecha contra las candidatas", async () => {
    const llmJson = JSON.stringify({
      items: [
        {
          category: "recall",
          title: "KIND retira granola por riesgo de maní",
          summary_es: "KIND retiró una granola por maní no declarado.",
          summary_en: "KIND recalled a granola for undeclared peanuts.",
          deep_dive_es: "Reporte de Yahoo; verifica el alcance en la fuente.",
          deep_dive_en: "Yahoo report; check the scope at the source.",
          sentiment: "negative",
          date: "2020-01-01", // el LLM miente en la fecha: debe imponerse la del RSS
          source_name: "Fuente inventada",
          source_url: YAHOO_URL,
        },
        {
          category: "news",
          title: "Hallazgo inventado",
          summary_es: "No existe.",
          summary_en: "Does not exist.",
          deep_dive_es: "No existe.",
          deep_dive_en: "Does not exist.",
          sentiment: "neutral",
          date: "2026-12-01",
          source_name: "Blog",
          source_url: "https://inventada.example/hallazgo",
        },
      ],
    });

    const calls: { url: string; init?: RequestInit }[] = [];
    const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.includes("generativelanguage.googleapis.com")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { tools?: unknown[] };
        if (body.tools) return Response.json({ error: { code: 429, message: "quota" } }, { status: 429 });
        return geminiReply(llmJson);
      }
      if (url.includes("bing.com/news/search")) {
        return new Response(RSS_XML, { status: 200, headers: { "Content-Type": "application/xml" } });
      }
      throw new Error("URL inesperada: " + url);
    });
    globalThis.fetch = mock as unknown as typeof fetch;

    const res = await runWebRadar(ctx());
    expect(res.ok).toBe(true);
    expect(res.source).toBe("news_rss");
    expect(res.items).toHaveLength(1);
    expect(res.dropped).toBe(1);
    expect(res.error).toBeUndefined();

    const item = res.items[0];
    expect(item.date).toBe("2026-12-02"); // fecha real del RSS, no la del LLM
    expect(item.sourceUrl).toBe(YAHOO_URL);
    expect(item.sourceName).toBe("Yahoo"); // fuente de la candidata, no la inventada
    expect(item.category).toBe("recall");
    expect(item.matchLevel).toBe("possible");
    expect(item.text.es.title).toBe("KIND retira granola por riesgo de maní");
    expect(item.text.en.summary).toBe("KIND recalled a granola for undeclared peanuts.");

    // 3 llamadas: grounding (falla 429), RSS (ok), formateador Gemini sin tools.
    expect(calls).toHaveLength(3);
    expect(calls[0].url).toContain("gemini-3.5-flash-lite:generateContent");
    expect(calls[1].url).toContain("bing.com/news/search");
    expect(calls[2].url).toContain("gemini-3.5-flash-lite:generateContent");

    const fmtBody = JSON.parse(String(calls[2].init?.body)) as {
      tools?: unknown[];
      generationConfig?: { responseJsonSchema?: unknown; responseMimeType?: string };
    };
    expect(fmtBody.tools).toBeUndefined();
    expect(fmtBody.generationConfig?.responseMimeType).toBe("application/json");
    expect(fmtBody.generationConfig?.responseJsonSchema).toBeTruthy();
    expect((calls[2].init?.headers as Record<string, string>)["x-goog-api-key"]).toBe("clave-secreta-de-prueba");
  });

  it("si el formateador falla, usa el respaldo determinista (solo titular/extracto RSS)", async () => {
    let bingCalls = 0;
    const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { tools?: unknown[] };
        if (body.tools) return Response.json({ error: { code: 429, message: "quota" } }, { status: 429 });
        return new Response("fallo del formateador", { status: 500 });
      }
      if (url.includes("bing.com/news/search")) {
        bingCalls += 1;
        return new Response(RSS_XML, { status: 200 });
      }
      throw new Error("URL inesperada: " + url);
    });
    globalThis.fetch = mock as unknown as typeof fetch;

    const res = await runWebRadar(ctx());
    expect(bingCalls).toBe(1);
    expect(res.ok).toBe(true);
    expect(res.source).toBe("news_rss");
    expect(res.error).toContain("formatter_http_500");
    expect(res.items).toHaveLength(1); // solo la de KIND; la otra es de otra marca
    const item = res.items[0];
    expect(item.text.es.title).toBe("KIND Granola Recall — FDA’s highest warning");
    expect(item.date).toBe("2026-12-02");
    expect(item.sourceUrl).toBe(YAHOO_URL);
    expect(item.sourceName).toBe("Yahoo");
    expect(item.category).toBe("recall");
    expect(item.text.es.summary).toContain("peanut risk");
    expect(item.text.en.summary).toContain("peanut risk");
  });

  it("si grounding y RSS fallan, devuelve ok:false con el error del grounding", async () => {
    const mock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        return Response.json({ error: { code: 429, message: "quota" } }, { status: 429 });
      }
      return new Response("caído", { status: 503 });
    });
    globalThis.fetch = mock as unknown as typeof fetch;

    const res = await runWebRadar(ctx());
    expect(res.ok).toBe(false);
    expect(res.source).toBe("grounding");
    expect(res.error).toContain("radar_http_429");
    expect(res.items).toEqual([]);
  });
});
