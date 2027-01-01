/** Detección de código de barras sobre una imagen fija (BarcodeDetector nativo + html5-qrcode). */

function cleanGtin(raw: string | undefined | null): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  return /^\d{8,14}$/.test(digits) ? digits : null;
}

interface NativeDetector {
  detect(source: ImageBitmapSource): Promise<{ rawValue?: string }[]>;
}

export async function detectBarcodeFromBlob(blob: Blob): Promise<string | null> {
  const w = window as unknown as {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => NativeDetector;
  };

  if (typeof w.BarcodeDetector === "function") {
    try {
      const detector = new w.BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
      const codes = await detector.detect(blob);
      for (const c of codes) {
        const digits = cleanGtin(c.rawValue);
        if (digits) return digits;
      }
    } catch {
      // continúa con el fallback
    }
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

/** Bucle ligero de detección en vivo (si el navegador soporta BarcodeDetector). */
export function createLiveBarcodeLoop(
  video: HTMLVideoElement,
  onCode: (digits: string) => void,
): () => void {
  const w = window as unknown as {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => NativeDetector;
  };
  if (typeof w.BarcodeDetector !== "function") return () => undefined;
  let detector: NativeDetector;
  try {
    detector = new w.BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
  } catch {
    return () => undefined;
  }
  let stopped = false;
  let timer: number | null = null;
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
    if (!stopped) timer = window.setTimeout(tick, 380);
  };
  timer = window.setTimeout(tick, 450);
  return () => {
    stopped = true;
    if (timer !== null) window.clearTimeout(timer);
  };
}
