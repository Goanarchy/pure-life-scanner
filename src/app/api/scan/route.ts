import { z } from "zod";
import type { ScanRequest } from "@/lib/contracts/stream";
import { formatZodError } from "@/lib/ai/json";
import { runScanPipeline, toErrorEvent } from "@/lib/server/scanPipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ImageSchema = z
  .object({
    base64: z.string().min(32).max(8_000_000),
    mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  })
  .strict();

const ScanRequestSchema = z
  .object({
    mode: z.enum(["live", "demo"]),
    demoId: z.string().min(1).max(40).optional(),
    barcodeHint: z.string().regex(/^\d{8,14}$/).optional(),
    images: z.array(ImageSchema).min(1).max(4).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.mode === "live" && (!val.images || val.images.length === 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["images"], message: "live mode requires at least one image" });
    }
    if (val.mode === "demo" && !val.demoId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["demoId"], message: "demo mode requires demoId" });
    }
  });

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  const parsed = ScanRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "INVALID_REQUEST", detail: formatZodError(parsed.error) }, { status: 400 });
  }
  const body = parsed.data as ScanRequest;

  const encoder = new TextEncoder();
  let aborted = false;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };
      const emit = (event: string, data: unknown) => {
        if (aborted || closed) return;
        send(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };
      const heartbeat = setInterval(() => {
        if (!aborted && !closed) send(": keep-alive\n\n");
      }, 10_000);

      try {
        await runScanPipeline(body, emit, () => aborted);
      } catch (err) {
        if (!aborted) emit("error", toErrorEvent(err));
      } finally {
        clearInterval(heartbeat);
        closed = true;
        try {
          controller.close();
        } catch {
          // el cliente ya cerró el stream
        }
      }
    },
    cancel() {
      aborted = true;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
