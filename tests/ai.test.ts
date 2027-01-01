import { describe, expect, it } from "vitest";
import { extractJsonObject, formatZodError, truncate } from "@/lib/ai/json";
import {
  RadarLLMOutputSchema,
  finalizeRadarOutput,
  normalizeUrlKey,
  type RadarLLMOutput,
} from "@/lib/ai/radar";

function llmItem(overrides: Partial<RadarLLMOutput["items"][number]> = {}): RadarLLMOutput["items"][number] {
  return {
    category: "news",
    title: "Item",
    summary_es: "Resumen",
    summary_en: "Summary",
    deep_dive_es: "Detalle",
    deep_dive_en: "Detail",
    sentiment: "neutral",
    date: "2026-01-15",
    source_name: "FDA",
    source_url: "https://www.fda.gov/news/one",
    ...overrides,
  };
}

describe("extractJsonObject", () => {
  it("extrae un objeto JSON aunque venga con texto, BOM y cercas markdown", () => {
    const text = '\uFEFFAquí está el resultado:\n```json\n{"items":[{"title":"Hola"}],"ok":true}\n```\nFin.';
    expect(extractJsonObject(text)).toEqual({ items: [{ title: "Hola" }], ok: true });
  });

  it("funciona con JSON plano", () => {
    expect(extractJsonObject('{"a":1}')).toEqual({ a: 1 });
  });

  it("falla si no hay un objeto JSON o está mal formado", () => {
    expect(() => extractJsonObject("sin json aquí")).toThrow("No JSON object found");
    expect(() => extractJsonObject("}{")).toThrow("No JSON object found");
    expect(() => extractJsonObject("{ esto no es json }")).toThrow();
  });
});

describe("formatZodError y truncate", () => {
  it("resume los primeros errores de Zod con su ruta", () => {
    const parsed = RadarLLMOutputSchema.safeParse({ items: [{ ...llmItem(), category: "invalid", date: "ayer" }] });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const msg = formatZodError(parsed.error);
      expect(msg).toContain("items.0.category");
      expect(msg).toContain("items.0.date");
    }
  });

  it("trunca textos largos con elipsis", () => {
    expect(truncate("abcdefghij", 5)).toBe("abcde…");
    expect(truncate("abc", 5)).toBe("abc");
  });
});

describe("normalizeUrlKey", () => {
  it("ignora www, mayúsculas del host, hash, utm_* y barra final", () => {
    const a = normalizeUrlKey("https://www.FDA.gov/Recalls/Foo/?utm_source=x&utm_medium=y&b=2#top");
    const b = normalizeUrlKey("https://fda.gov/Recalls/Foo?b=2");
    expect(a).toBe("https://fda.gov/Recalls/Foo?b=2");
    expect(a).toBe(b);
  });

  it("conserva parámetros que no son utm y tolera URLs inválidas", () => {
    expect(normalizeUrlKey("https://example.org/a?id=7&utm_campaign=z")).toBe("https://example.org/a?id=7");
    expect(normalizeUrlKey("  No es URL ")).toBe("no es url");
  });
});

describe("finalizeRadarOutput: verificación estricta de citas", () => {
  const citedFda = "https://www.fda.gov/news/one?utm_source=search";
  const citedEfsa = "https://efsa.europa.eu/news/two";
  const citations = new Map<string, string>([
    [normalizeUrlKey(citedFda), citedFda],
    [normalizeUrlKey(citedEfsa), citedEfsa],
  ]);

  it("acepta solo hallazgos cuya URL coincide con una cita real y conserva la URL citada", () => {
    const parsed: RadarLLMOutput = {
      items: [
        llmItem({
          category: "recall",
          title: "Retiro de prueba",
          source_url: "https://fda.gov/news/one?utm_source=otro#x",
        }),
        llmItem({ category: "study", title: "Estudio EFSA", source_url: "https://efsa.europa.eu/news/two/" }),
      ],
    };
    const res = finalizeRadarOutput(parsed, citations);
    expect(res.ok).toBe(true);
    expect(res.dropped).toBe(0);
    expect(res.items).toHaveLength(2);
    expect(res.items[0].sourceUrl).toBe("https://www.fda.gov/news/one?utm_source=search");
    expect(res.items[0].category).toBe("recall");
    expect(res.items[0].matchLevel).toBe("possible"); // un recall web nunca se marca confirmado
    expect(res.items[0].curated).toBe(false);
    expect(res.items[0].text.en.title).toBe("Retiro de prueba");
    expect(res.items[1].matchLevel).toBe("not_applicable");
    expect(res.items[1].sourceUrl).toBe("https://efsa.europa.eu/news/two");
    expect(new Set(res.citations)).toEqual(
      new Set(["https://www.fda.gov/news/one?utm_source=search", "https://efsa.europa.eu/news/two"]),
    );
  });

  it("descarta URLs inventadas o de dominios que no están en las citas", () => {
    const parsed: RadarLLMOutput = {
      items: [
        llmItem({ title: "Válido", source_url: "https://www.fda.gov/news/one" }),
        llmItem({ title: "Inventado", source_url: "https://fda.gov/news/inventado" }),
        llmItem({ title: "Otro dominio", source_url: "https://blog-spam.example/recall" }),
      ],
    };
    const res = finalizeRadarOutput(parsed, citations);
    expect(res.items.map((i) => i.text.es.title)).toEqual(["Válido"]);
    expect(res.dropped).toBe(2);
    expect(res.citations).toHaveLength(2);
  });

  it("descarta todos los hallazgos si no hay ninguna cita", () => {
    const parsed: RadarLLMOutput = {
      items: [llmItem({ source_url: "https://www.fda.gov/news/one" })],
    };
    const res = finalizeRadarOutput(parsed, new Map());
    expect(res.items).toEqual([]);
    expect(res.dropped).toBe(1);
    expect(res.citations).toEqual([]);
  });

  it("limita la salida a 8 hallazgos verificados", () => {
    const many = new Map<string, string>();
    const items: RadarLLMOutput["items"] = [];
    for (let i = 0; i < 11; i++) {
      const url = `https://example.org/news/${i}`;
      many.set(normalizeUrlKey(url), url);
      items.push(llmItem({ title: `Item ${i}`, source_url: url }));
    }
    const res = finalizeRadarOutput({ items }, many);
    expect(res.items).toHaveLength(8);
    expect(res.dropped).toBe(0);
  });
});

describe("RadarLLMOutputSchema", () => {
  it("acepta una salida válida y rechaza fechas o URLs inválidas", () => {
    expect(RadarLLMOutputSchema.safeParse({ items: [llmItem()] }).success).toBe(true);
    expect(RadarLLMOutputSchema.safeParse({ items: [llmItem({ date: "15/01/2026" })] }).success).toBe(false);
    expect(RadarLLMOutputSchema.safeParse({ items: [llmItem({ source_url: "no-es-url" })] }).success).toBe(false);
    expect(RadarLLMOutputSchema.safeParse({ items: Array.from({ length: 13 }, () => llmItem()) }).success).toBe(false);
  });

  it("acepta fechas año-mes (YYYY-MM) además de YYYY-MM-DD", () => {
    expect(RadarLLMOutputSchema.safeParse({ items: [llmItem({ date: "2026-01" })] }).success).toBe(true);
  });
});
