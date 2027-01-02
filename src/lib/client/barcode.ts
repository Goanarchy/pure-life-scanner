/**
 * Detección de código de barras de próxima generación:
 * - Solo formatos GTIN comerciales (ean_13, ean_8, upc_a, upc_e); excluye code_128/code_39
 *   para no confundir números de lote, fechas o etiquetas internas con productos.
 * - Validación obligatoria de dígito verificador GS1 Mod-10 (elimina lecturas erróneas de 1 dígito).
 * - Consenso multi-frame y selección del código más cercano al centro del encuadre.
 */

import {
  RETAIL_BARCODE_FORMATS,
  cleanGtinDigits,
  expandUpcE,
  isValidGs1CheckDigit,
  sameGtin,
} from "@/lib/shared/gtin";

function normalizeRetailBarcode(raw: string | undefined | null, format?: string | null): string | null {
  const digits = cleanGtinDigits(raw);
  if (!digits) return null;
  if (!isValidGs1CheckDigit(digits, format)) return null;
  if (format === "upc_e" && digits.length === 8) {
    return expandUpcE(digits) ?? digits;
  }
  return digits;
}

interface DetectedBarcode {
  rawValue?: string;
  format?: string;
  boundingBox?: { x: number; y: number; width: number; height: number };
}

interface DetectorLike {
  detect(source: ImageBitmapSource): Promise<DetectedBarcode[]>;
}

let detectorPromise: Promise<DetectorLike | null> | null = null;

async function getBarcodeDetector(): Promise<DetectorLike | null> {
  if (detectorPromise) return detectorPromise;
  detectorPromise = (async () => {
    const w = window as unknown as {
      BarcodeDetector?: new (opts?: { formats?: string[] }) => DetectorLike;
    };
    if (typeof w.BarcodeDetector === "function") {
      try {
        return new w.BarcodeDetector({ formats: [...RETAIL_BARCODE_FORMATS] });
      } catch {
        // Fallback al ponyfill WASM
      }
    }
    try {
      const mod = await import("barcode-detector/ponyfill");
      return new mod.BarcodeDetector({ formats: [...RETAIL_BARCODE_FORMATS] }) as unknown as DetectorLike;
    } catch {
      return null;
    }
  })();
  return detectorPromise;
}

export async function detectBarcodeFromBlob(blob: Blob): Promise<string | null> {
  try {
    const detector = await getBarcodeDetector();
    if (detector) {
      const codes = await detector.detect(blob);
      for (const c of codes) {
        const digits = normalizeRetailBarcode(c.rawValue, c.format);
        if (digits) return digits;
      }
    }
  } catch {
    // Fallback abajo si el blob no pudo decodificarse
  }

  try {
    const { Html5Qrcode } = await import("html5-qrcode");
    const holderId = `pls-qr-${Math.random().toString(36).slice(2)}`;
    const holder = document.createElement("div");
    holder.id = holderId;
    holder.style.position = "fixed";
    holder.style.left = "-10000px";
    holder.style.top = "0";
    holder.style.width = "320px";
    holder.style.height = "240px";
    holder.setAttribute("aria-hidden", "true");
    document.body.appendChild(holder);
    const scanner = new Html5Qrcode(holderId, { verbose: false });
    try {
      const file = new File([blob], "capture.jpg", { type: blob.type || "image/jpeg" });
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3200));
      const decoded = await Promise.race([scanner.scanFile(file, false), timeout]);
      if (typeof decoded === "string") return normalizeRetailBarcode(decoded, null);
      return null;
    } finally {
      try {
        scanner.clear();
      } catch {
        // el escáner no llegó a inicializarse
      }
      holder.remove();
    }
  } catch {
    return null;
  }
}

function pickCenteredBarcode(codes: DetectedBarcode[], width: number, height: number): string | null {
  const valid: { digits: string; dist: number }[] = [];
  const cx = width / 2;
  const cy = height / 2;
  for (const c of codes) {
    const digits = normalizeRetailBarcode(c.rawValue, c.format);
    if (!digits) continue;
    if (c.boundingBox && width > 0 && height > 0) {
      const bx = c.boundingBox.x + c.boundingBox.width / 2;
      const by = c.boundingBox.y + c.boundingBox.height / 2;
      const dx = bx - cx;
      const dy = by - cy;
      valid.push({ digits, dist: Math.hypot(dx, dy) });
    } else {
      valid.push({ digits, dist: 0 });
    }
  }
  if (valid.length === 0) return null;
  valid.sort((a, b) => a.dist - b.dist);
  return valid[0].digits;
}

const CONSENSUS_HITS = 2;
const CONSENSUS_WINDOW_MS = 1800;
const STALE_CLEAR_MS = 2600;

/**
 * Bucle ligero de detección en vivo sin copiar frames 4K a canvas.
 * - Exige consenso de 2 lecturas válidas (GS1) del mismo GTIN antes de confirmar.
 * - Si el usuario apunta a otro producto, actualiza o limpia automáticamente el código.
 */
export function createLiveBarcodeLoop(
  video: HTMLVideoElement,
  onCode: (digits: string) => void,
  onClear?: () => void,
): () => void {
  let stopped = false;
  let timer: number | null = null;
  let candidate: string | null = null;
  let candidateHits = 0;
  let candidateAt = 0;
  let confirmed: string | null = null;
  let lastConfirmedAt = 0;

  void getBarcodeDetector().then((detector) => {
    if (!detector || stopped) return;
    const tick = async () => {
      if (stopped) return;
      const now = Date.now();
      let seen: string | null = null;
      if (video.readyState >= 2 && video.videoWidth > 0) {
        try {
          const codes = await detector.detect(video);
          seen = pickCenteredBarcode(codes, video.videoWidth, video.videoHeight);
        } catch {
          // frame no disponible; se reintenta
        }
      }

      if (seen) {
        if (confirmed && sameGtin(seen, confirmed)) {
          lastConfirmedAt = now;
          candidate = seen;
          candidateHits = CONSENSUS_HITS;
          candidateAt = now;
        } else if (candidate && sameGtin(seen, candidate) && now - candidateAt <= CONSENSUS_WINDOW_MS) {
          candidateHits += 1;
          candidateAt = now;
          if (candidateHits >= CONSENSUS_HITS) {
            confirmed = seen;
            lastConfirmedAt = now;
            onCode(seen);
          }
        } else {
          candidate = seen;
          candidateHits = 1;
          candidateAt = now;
        }
      } else if (confirmed && now - lastConfirmedAt > STALE_CLEAR_MS) {
        confirmed = null;
        candidate = null;
        candidateHits = 0;
        onClear?.();
      } else if (candidate && now - candidateAt > CONSENSUS_WINDOW_MS) {
        candidate = null;
        candidateHits = 0;
      }

      if (!stopped) timer = window.setTimeout(tick, 300);
    };
    timer = window.setTimeout(tick, 280);
  });

  return () => {
    stopped = true;
    if (timer !== null) window.clearTimeout(timer);
  };
}
