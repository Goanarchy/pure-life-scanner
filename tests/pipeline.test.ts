import { afterEach, describe, expect, it } from "vitest";
import { ScanResultSchema } from "@/lib/contracts/schemas";
import type { ResultEnvelope, ScanRequest } from "@/lib/contracts/stream";
import { PipelineError, runScanPipeline, toErrorEvent } from "@/lib/server/scanPipeline";

interface CapturedEvent {
  event: string;
  data: unknown;
}

async function run(req: ScanRequest): Promise<CapturedEvent[]> {
  const events: CapturedEvent[] = [];
  await runScanPipeline(req, (event, data) => events.push({ event, data }), () => false);
  return events;
}

type StageEv = { id: string; status: string; detail?: string };

describe("runScanPipeline — modo demo", () => {
  it("granola: emite etapas activas/cerradas, partial y result válido con 100 Excelente", async () => {
    const events = await run({ mode: "demo", demoId: "granola" });
    expect(events.map((e) => e.event)).toEqual([
      "stage",
      "stage",
      "stage",
      "stage",
      "stage",
      "stage",
      "stage",
      "partial",
      "stage",
      "result",
    ]);

    const stages = events.filter((e) => e.event === "stage").map((e) => e.data as StageEv);
    expect(stages.map((s) => `${s.id}:${s.status}`)).toEqual([
      "decode:active",
      "decode:done",
      "audit:active",
      "audit:done",
      "glossary:active",
      "glossary:done",
      "radar:active",
      "radar:done",
    ]);
    expect(stages[0].detail).toBe("demo:fixture");
    expect(stages[1].detail).toBe("demo:extraction");
    expect(stages[2].detail).toBeUndefined(); // audit:active no lleva detalle
    expect(stages[3].detail).toBe("merge:demo");
    expect(stages[4].detail).toBe("lexicon@1.0");
    expect(stages[5].detail).toBe("lexicon:0");
    expect(stages[6].detail).toBe("demo:radar");
    expect(stages[7].detail).toBe("demo:1");

    const partial = events.find((e) => e.event === "partial")!.data as {
      source: string;
      count: number;
      titles: { es: string; en: string }[];
    };
    expect(partial.source).toBe("web");
    expect(partial.count).toBe(1);
    expect(partial.titles[0].es).toContain("OMS");
    expect(partial.titles[0].en).toContain("WHO");

    const envelope = events.at(-1)!.data as ResultEnvelope;
    expect(envelope.meta).toMatchObject({
      demo: true,
      provider: "demo",
      images: 1,
      radar: {
        webConfigured: true,
        webOk: true,
        openFdaOk: true,
        curated: 0,
        factor: 1,
      },
    });
    expect(envelope.meta.warnings).toHaveLength(1);
    expect(envelope.meta.warnings[0].es).toContain("Modo demo");
    expect(envelope.meta.warnings[0].en).toContain("Demo mode");
    expect(envelope.meta.elapsedMs).toBeGreaterThanOrEqual(1000);

    const es = ScanResultSchema.parse(envelope.result.es);
    const en = ScanResultSchema.parse(envelope.result.en);
    expect(es.deterministic_verdict.score_0_to_100).toBe(100);
    expect(es.deterministic_verdict.grade_label).toBe("Excelente");
    expect(en.deterministic_verdict.grade_label).toBe("Excelente");
    expect(en.deterministic_verdict.score_0_to_100).toBe(100);
    expect(es.deterministic_verdict.headline).not.toBe(en.deterministic_verdict.headline);
  });

  it("soda: emite partial curado + web y result con 49 Malo", async () => {
    const events = await run({ mode: "demo", demoId: "soda" });
    const partials = events.filter((e) => e.event === "partial").map((e) => e.data as { source: string; count: number });
    expect(partials.map((p) => `${p.source}:${p.count}`)).toEqual(["curated:1", "web:1"]);

    const envelope = events.at(-1)!.data as ResultEnvelope;
    expect(envelope.meta.radar.curated).toBe(1);
    expect(envelope.meta.radar.factor).toBe(1);
    const es = ScanResultSchema.parse(envelope.result.es);
    expect(es.deterministic_verdict.score_0_to_100).toBe(49);
    expect(es.deterministic_verdict.grade_label).toBe("Malo");
    expect(es.global_intelligence.banned_or_restricted_countries).toHaveLength(1);
    expect(envelope.result.en.deterministic_verdict.grade_label).toBe("Malo");
  }, 10_000);

  it("demo desconocida: PipelineError DEMO_NOT_FOUND no reintentable sin eventos", async () => {
    const events: CapturedEvent[] = [];
    let caught: unknown;
    try {
      await runScanPipeline({ mode: "demo", demoId: "no-existe" }, (event, data) => events.push({ event, data }), () => false);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(PipelineError);
    expect((caught as PipelineError).code).toBe("DEMO_NOT_FOUND");
    expect(toErrorEvent(caught)).toMatchObject({ code: "DEMO_NOT_FOUND", retryable: false });
    expect(events).toEqual([]);
  });

  it("demo sin demoId: DEMO_NOT_FOUND", async () => {
    await expect(run({ mode: "demo" })).rejects.toMatchObject({ code: "DEMO_NOT_FOUND" });
  });

  it("respeta la cancelación: si se aborta durante la primera espera no emite resultado", async () => {
    const events: CapturedEvent[] = [];
    let aborted = false;
    const p = runScanPipeline(
      { mode: "demo", demoId: "granola" },
      (event, data) => {
        events.push({ event, data });
        if (event === "stage") aborted = true;
      },
      () => aborted,
    );
    await p;
    // Solo debe haber emitido la etapa inicial "decode:active" antes de abortar.
    expect(events.map((e) => e.event)).toEqual(["stage"]);
    expect((events[0].data as StageEv).status).toBe("active");
  }, 10_000);
});

describe("runScanPipeline — modo live sin proveedor / validación previa", () => {
  const saved: Record<string, string | undefined> = {};
  const keys = ["OPENAI_API_KEY", "GEMINI_API_KEY", "AI_PROVIDER"];

  afterEach(() => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  function stashEnv() {
    for (const k of keys) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  }

  it("sin claves de IA: VISION_NOT_CONFIGURED no reintentable", async () => {
    stashEnv();
    const events: CapturedEvent[] = [];
    let caught: unknown;
    try {
      await runScanPipeline(
        { mode: "live", images: [{ base64: "A".repeat(64), mimeType: "image/jpeg" }] },
        (event, data) => events.push({ event, data }),
        () => false,
      );
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(PipelineError);
    expect((caught as PipelineError).code).toBe("VISION_NOT_CONFIGURED");
    expect(toErrorEvent(caught)).toMatchObject({ code: "VISION_NOT_CONFIGURED", retryable: false });
    expect(events).toEqual([]);
  });

  it("con proveedor configurado pero sin imágenes: NO_IMAGE antes de llamar a red", async () => {
    stashEnv();
    process.env.AI_PROVIDER = "openai";
    process.env.OPENAI_API_KEY = "clave-de-prueba-sin-red";
    await expect(run({ mode: "live" })).rejects.toMatchObject({ code: "NO_IMAGE", retryable: false });
    await expect(run({ mode: "live", images: [] })).rejects.toMatchObject({ code: "NO_IMAGE" });
  });

  it("con más de 4 imágenes: TOO_MANY_IMAGES antes de llamar a red", async () => {
    stashEnv();
    process.env.AI_PROVIDER = "openai";
    process.env.OPENAI_API_KEY = "clave-de-prueba-sin-red";
    const img = { base64: "A".repeat(64), mimeType: "image/jpeg" as const };
    await expect(run({ mode: "live", images: [img, img, img, img, img] })).rejects.toMatchObject({
      code: "TOO_MANY_IMAGES",
      retryable: false,
    });
  });

  it("toErrorEvent convierte errores desconocidos en INTERNAL_ERROR reintentable", () => {
    const ev = toErrorEvent(new Error("boom"));
    expect(ev).toEqual({ code: "INTERNAL_ERROR", detail: "boom", retryable: true });
    expect(toErrorEvent("texto")).toMatchObject({ code: "INTERNAL_ERROR", retryable: true });
  });
});
