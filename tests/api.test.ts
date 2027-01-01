import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/scan/route";

function post(body: string, contentType = "application/json"): Promise<Response> {
  return POST(
    new Request("http://localhost:3000/api/scan", {
      method: "POST",
      headers: { "Content-Type": contentType },
      body,
    }),
  );
}

interface SseMessage {
  event: string;
  data: string;
}

function parseSse(text: string): SseMessage[] {
  const out: SseMessage[] = [];
  for (const block of text.split(/\r?\n\r?\n/)) {
    const lines = block.split(/\r?\n/).filter((l) => l.length > 0 && !l.startsWith(":"));
    if (lines.length === 0) continue;
    let event = "message";
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length > 0) out.push({ event, data: dataLines.join("\n") });
  }
  return out;
}

describe("POST /api/scan", () => {
  it("rechaza JSON inválido con 400 INVALID_JSON", async () => {
    const res = await post("{no es json");
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: "INVALID_JSON" });
  });

  it.each([
    ["live sin imágenes", { mode: "live" }],
    ["demo sin demoId", { mode: "demo" }],
    ["modo desconocido", { mode: "otro" }],
    ["propiedad extra", { mode: "demo", demoId: "granola", extra: true }],
    ["barcodeHint inválido", { mode: "demo", demoId: "granola", barcodeHint: "abc" }],
    ["imagen con mime no permitido", { mode: "live", images: [{ base64: "A".repeat(64), mimeType: "image/gif" }] }],
    ["más de 4 imágenes", { mode: "live", images: Array.from({ length: 5 }, () => ({ base64: "A".repeat(64), mimeType: "image/png" })) }],
  ])("rechaza %s con 400 INVALID_REQUEST", async (_label, body) => {
    const res = await post(JSON.stringify(body));
    expect(res.status).toBe(400);
    const json = (await res.json()) as { error: string; detail?: string };
    expect(json.error).toBe("INVALID_REQUEST");
    expect(typeof json.detail).toBe("string");
  });

  it("demo desconocida: 200 SSE con evento error DEMO_NOT_FOUND", async () => {
    const res = await post(JSON.stringify({ mode: "demo", demoId: "nope" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const messages = parseSse(await res.text());
    expect(messages.map((m) => m.event)).toEqual(["error"]);
    expect(JSON.parse(messages[0].data)).toMatchObject({ code: "DEMO_NOT_FOUND", retryable: false });
  });

  it("demo granola: 200 SSE con etapas, partial y result; cabeceras anti-caché", async () => {
    const res = await post(JSON.stringify({ mode: "demo", demoId: "granola" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("cache-control")).toContain("no-store");
    const messages = parseSse(await res.text());
    const names = messages.map((m) => m.event);
    expect(names[0]).toBe("stage");
    expect(names).toContain("partial");
    expect(names.at(-1)).toBe("result");
    const resultMsg = messages.at(-1)!;
    const envelope = JSON.parse(resultMsg.data) as {
      result: { es: { deterministic_verdict: { score_0_to_100: number; grade_label: string } } };
      meta: { demo: boolean; provider: string };
    };
    expect(envelope.meta).toMatchObject({ demo: true, provider: "demo" });
    expect(envelope.result.es.deterministic_verdict.score_0_to_100).toBe(100);
    expect(envelope.result.es.deterministic_verdict.grade_label).toBe("Excelente");
  }, 10_000);

  it("acepta profileFlags y contextOverride v2.0 sin responder 400", async () => {
    const res = await post(
      JSON.stringify({
        mode: "demo",
        demoId: "granola",
        profileFlags: {
          allergenFlags: ["peanuts"],
          strictSodium: true,
          strictAddedSugar: false,
          strictRefinedCarbs: false,
          strictCaffeine: false,
          strictArtificialSweeteners: false,
          strictSyntheticColors: false,
          goalPostWorkout: false,
          isChild: false,
          isSenior: false,
          isPregnant: false,
        },
        contextOverride: {
          targetUser: "child_4_12",
          extraAllergens: ["sesame"],
          goalOverride: null,
          rawTranscript: "es para mi hijo",
          extractedAt: "2027-01-01T12:00:00.000Z",
        },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const messages = parseSse(await res.text());
    expect(messages.at(-1)?.event).toBe("result");
  }, 10_000);
});
