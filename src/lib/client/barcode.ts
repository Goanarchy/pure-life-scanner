/**
 * Detección de código de barras de próxima generación:
 * - Usa BarcodeDetector nativo (hardware-accelerated) en Chrome Android.
 * - Fallback automático a `barcode-detector/ponyfill` (zxing-wasm en C++) en iOS Safari / Firefox / Desktop.
 */

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39"] as const;

function cleanGtin(raw: string | undefined | null): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  return /^\d{8,14}$/.test(digits) ? digits : null;
}

interface DetectorLike {
  detect(source: ImageBitmapSource): Promise<{ rawValue?: string }[]>;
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
        return new w.BarcodeDetector({ formats: [...FORMATS] });
      } catch {
        // Fallback al ponyfill WASM
      }
    }
    try {
      const mod = await import("barcode-detector/ponyfill");
      return new mod.BarcodeDetector({ formats: [...FORMATS] }) as unknown as DetectorLike;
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
        const digits = cleanGtin(c.rawValue);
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
      if (typeof decoded === "string") return cleanGtin(decoded);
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

/**
 * Bucle ligero de detección en vivo sin copiar frames 4K a canvas.
 * Funciona nativo en Chrome Android y con zxing-wasm en iOS/Desktop.
 */
export function createLiveBarcodeLoop(
  video: HTMLVideoElement,
  onCode: (digits: string) => void,
): () => void {
  let stopped = false;
  let timer: number | null = null;

  void getBarcodeDetector().then((detector) => {
    if (!detector || stopped) return;
    const tick = async () => {
      if (stopped) return;
      if (video.readyState >= 2 && video.videoWidth > 0) {
        try {
          const codes = await detector.detect(video);
          for (const c of codes) {
            const digits = cleanGtin(c.rawValue);
            if (digits) {
              onCode(digits);
              break;
            }
          }
        } catch {
          // frame no disponible; se reintenta
        }
      }
      if (!stopped) timer = window.setTimeout(tick, 320);
    };
    timer = window.setTimeout(tick, 300);
  });

  return () => {
    stopped = true;
    if (timer !== null) window.clearTimeout(timer);
  };
}
