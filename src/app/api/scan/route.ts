import { z } from "zod";
import { ProfileRuleFlagsSchema, ScanContextOverrideSchema } from "@/lib/contracts/schemas";
import type { ScanRequest } from "@/lib/contracts/stream";
import { formatZodError } from "@/lib/ai/json";
import { runScanPipeline, toErrorEvent } from "@/lib/server/scanPipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY_BYTES = 16 * 1024 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(request: Request): boolean {
  if (process.env.NODE_ENV === "test") return true;
  const fwd = request.headers.get("x-forwarded-for");
  const ip = (fwd?.split(",")[0] ?? request.headers.get("x-real-ip") ?? "local").trim();
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now >= bucket.resetAt) {
    if (rateBuckets.size > 1000) {
      for (const [k, v] of rateBuckets) {
        if (now >= v.resetAt) rateBuckets.delete(k);
      }
    }
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (bucket.count >= RATE_LIMIT_MAX_REQUESTS) return false;
  bucket.count += 1;
  return true;
}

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
    voiceContext: z.string().max(1000).optional(),
    profileFlags: ProfileRuleFlagsSchema.optional(),
    contextOverride: ScanContextOverrideSchema.optional(),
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
  if (!checkRateLimit(request)) {
    return Response.json(
      { error: "RATE_LIMITED", detail: "Demasiadas solicitudes. Espera un momento e inténtalo de nuevo." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return Response.json({ error: "IMAGE_TOO_LARGE", detail: "El tamaño de la solicitud excede el límite permitido." }, { status: 413 });
  }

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
  const abortController = new AbortController();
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
        await runScanPipeline(body, emit, () => aborted, abortController.signal);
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
      abortController.abort();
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
