import { afterEach, describe, expect, it, vi } from "vitest";
import { buildOpenFdaUrls, fetchOpenFdaRecalls } from "@/lib/server/openfda";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

describe("openFDA: api_key opcional", () => {
  it("buildOpenFdaUrls añade api_key solo a la URL de red y nunca a la URL de fuente", () => {
    const sinClave = buildOpenFdaUrls("granola");
    expect(sinClave.fetchUrl).toBe(sinClave.sourceUrl);
    expect(sinClave.sourceUrl).toContain("search=product_description%3Agranola");

    const conClave = buildOpenFdaUrls("granola", "clave-fda-secreta");
    expect(conClave.sourceUrl).not.toContain("clave-fda-secreta");
    expect(conClave.sourceUrl).not.toContain("api_key");
    expect(conClave.fetchUrl).toBe(`${conClave.sourceUrl}&api_key=clave-fda-secreta`);
    // Espacios o cadena vacía se ignoran.
    expect(buildOpenFdaUrls("granola", "   ").fetchUrl).not.toContain("api_key");
  });

  it("envía la clave a la API, pero la URL de fuente del hallazgo queda limpia", async () => {
    const record = {
      recall_number: "F-1234-2026",
      recalling_firm: "Andes Harvest",
      product_description: "Granola Integral with Almonds",
      reason_for_recall: "undeclared almond",
      classification: "Class I",
      status: "Ongoing",
      report_date: "20261201",
      code_info: "LOT 2026-01",
      distribution_pattern: "National",
    };
    const mock = vi.fn(async () => Response.json({ results: [record] }));
    globalThis.fetch = mock as unknown as typeof fetch;

    const res = await fetchOpenFdaRecalls(
      { brand: "Andes Harvest", name: "Granola Integral", barcodes: [], lots: [], plantCodes: [], packDates: [], bestByDates: [] },
      1000,
      "clave-fda-secreta",
    );

    expect(res.ok).toBe(true);
    expect(res.items).toHaveLength(1);
    const item = res.items[0];
    expect(item.category).toBe("recall");
    expect(item.sourceName).toContain("openFDA");
    expect(item.sourceUrl).not.toContain("clave-fda-secreta");
    expect(item.sourceUrl).not.toContain("api_key");

    const [calledUrl] = mock.mock.calls[0] as unknown as [string];
    expect(calledUrl).toContain("api_key=clave-fda-secreta");
    expect(calledUrl).toContain("product_description%3Agranola");
  });

  it("sin clave no añade api_key", async () => {
    const mock = vi.fn(async () => new Response("not found", { status: 404 }));
    globalThis.fetch = mock as unknown as typeof fetch;

    // Token distinto ("cereal") para no reutilizar la caché del test anterior.
    const res = await fetchOpenFdaRecalls({ brand: null, name: "Cereal", barcodes: [], lots: [], plantCodes: [], packDates: [], bestByDates: [] }, 1000);
    expect(res.ok).toBe(true);
    expect(res.items).toEqual([]);
    const [calledUrl] = mock.mock.calls[0] as unknown as [string];
    expect(calledUrl).toContain("product_description%3Acereal");
    expect(calledUrl).not.toContain("api_key");
  });

  it("no genera falso positivo cuando el producto tiene un solo token genérico sin marca", async () => {
    const record = {
      recall_number: "F-9999-2026",
      recalling_firm: "Other Brand",
      product_description: "Organic Yogurt Strawberry",
      reason_for_recall: "foreign matter",
      classification: "Class II",
      status: "Ongoing",
      report_date: "20261201",
      code_info: "LOT 555",
      distribution_pattern: "National",
    };
    globalThis.fetch = vi.fn(async () => Response.json({ results: [record] })) as unknown as typeof fetch;

    const res = await fetchOpenFdaRecalls(
      { brand: "MiMarcaUnica", name: "Yogurt", barcodes: [], lots: [], plantCodes: [], packDates: [], bestByDates: [] },
      1000,
    );
    expect(res.ok).toBe(true);
    expect(res.items).toEqual([]);
  });
});
