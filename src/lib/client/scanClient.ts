import type {
  ErrorEvent,
  PartialRadarEvent,
  RequestPhotoEvent,
  ResultEnvelope,
  ScanRequest,
  StageEvent,
} from "@/lib/contracts/stream";

export interface ScanStreamHandlers {
  onStage?: (e: StageEvent) => void;
  onRequestPhoto?: (e: RequestPhotoEvent) => void;
  onPartial?: (e: PartialRadarEvent) => void;
  onResult?: (e: ResultEnvelope) => void;
  onError?: (e: ErrorEvent) => void;
}

function dispatch(event: string, data: unknown, handlers: ScanStreamHandlers) {
  switch (event) {
    case "stage":
      handlers.onStage?.(data as StageEvent);
      break;
    case "request_photo":
      handlers.onRequestPhoto?.(data as RequestPhotoEvent);
      break;
    case "partial":
      handlers.onPartial?.(data as PartialRadarEvent);
      break;
    case "result":
      handlers.onResult?.(data as ResultEnvelope);
      break;
    case "error":
      handlers.onError?.(data as ErrorEvent);
      break;
    default:
      break;
  }
}

function parseSseBlock(block: string): { event: string; data: string } | null {
  let event = "message";
  const dataLines: string[] = [];
  for (const line of block.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
  }
  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join("\n") };
}

/**
 * POST /api/scan y consume SSE con fetch + ReadableStream (EventSource no admite POST).
 * Los errores de red/antiparse se reportan vía onError; una cancelación (AbortError) no emite error.
 */
export async function streamScan(
  body: ScanRequest,
  handlers: ScanStreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch("/api/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (signal?.aborted) return;
    handlers.onError?.({
      code: "NETWORK",
      detail: err instanceof Error ? err.message : "fetch failed",
      retryable: true,
    });
    return;
  }

  if (!res.ok || !res.body) {
    let detail = `HTTP ${res.status}`;
    try {
      const text = await res.text();
      if (text) detail = text.slice(0, 400);
    } catch {
      // sin cuerpo
    }
    const code = res.status === 413 ? "IMAGE_TOO_LARGE" : res.status === 400 ? "INVALID_REQUEST" : "HTTP_ERROR";
    handlers.onError?.({ code, detail, retryable: res.status >= 500 });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let gotTerminal = false;

  const consume = (rawBlock: string) => {
    const parsed = parseSseBlock(rawBlock);
    if (!parsed) return;
    let data: unknown;
    try {
      data = JSON.parse(parsed.data);
    } catch {
      return;
    }
    if (parsed.event === "result" || parsed.event === "error") gotTerminal = true;
    dispatch(parsed.event, data, handlers);
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
      let idx = buffer.indexOf("\n\n");
      while (idx !== -1) {
        const block = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        consume(block);
        idx = buffer.indexOf("\n\n");
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) consume(buffer.replace(/\r\n/g, "\n"));
  } catch (err) {
    if (signal?.aborted) return;
    handlers.onError?.({
      code: "NETWORK",
      detail: err instanceof Error ? err.message : "stream read failed",
      retryable: true,
    });
    return;
  }

  if (!gotTerminal && !signal?.aborted) {
    handlers.onError?.({ code: "STREAM_CLOSED", retryable: true });
  }
}
