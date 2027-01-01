/** Utilidades de imagen en cliente: compresión, sin EXIF, miniaturas. */

export interface PreparedImage {
  base64: string;
  mimeType: "image/jpeg";
  previewUrl: string;
  thumb: string;
  width: number;
  height: number;
  name: string;
  bytes: number;
}

const MAX_INPUT_BYTES = 25 * 1024 * 1024;
const MAX_DIM = 1800;
const JPEG_QUALITY = 0.86;

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("IMAGE_DECODE"));
    img.src = url;
  });
}

async function renderToCanvas(blob: Blob, maxDim: number): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  let source: CanvasImageSource | null = null;
  let w = 0;
  let h = 0;
  let bmp: ImageBitmap | null = null;
  let url: string | null = null;
  try {
    if (typeof createImageBitmap === "function") {
      try {
        bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
        source = bmp;
        w = bmp.width;
        h = bmp.height;
      } catch {
        bmp = null;
      }
    }
    if (!source) {
      url = URL.createObjectURL(blob);
      const img = await loadImageElement(url);
      source = img;
      w = img.naturalWidth;
      h = img.naturalHeight;
    }
    if (!w || !h) throw new Error("IMAGE_DECODE");
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("IMAGE_DECODE");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(source, 0, 0, cw, ch);
    return { canvas, width: cw, height: ch };
  } finally {
    if (bmp && typeof bmp.close === "function") bmp.close();
    if (url) URL.revokeObjectURL(url);
  }
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("IMAGE_ENCODE"))),
      "image/jpeg",
      quality,
    );
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("IMAGE_READ"));
    reader.readAsDataURL(blob);
  });
}

/** Comprime a JPEG ≤1600 px y genera base64, preview y miniatura para historial. */
export async function prepareImage(file: Blob, name = "label.jpg"): Promise<PreparedImage> {
  if (file.size > MAX_INPUT_BYTES) {
    const err = new Error("IMAGE_TOO_LARGE");
    (err as Error & { code?: string }).code = "IMAGE_TOO_LARGE";
    throw err;
  }
  const { canvas, width, height } = await renderToCanvas(file, MAX_DIM);
  const blob = await canvasToJpegBlob(canvas, JPEG_QUALITY);
  const base64 = await blobToBase64(blob);
  const previewUrl = URL.createObjectURL(blob);

  const thumbCanvas = document.createElement("canvas");
  const tScale = Math.min(1, 200 / Math.max(width, height));
  thumbCanvas.width = Math.max(1, Math.round(width * tScale));
  thumbCanvas.height = Math.max(1, Math.round(height * tScale));
  const tctx = thumbCanvas.getContext("2d");
  let thumb = "";
  if (tctx) {
    tctx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
    try {
      thumb = thumbCanvas.toDataURL("image/jpeg", 0.6);
    } catch {
      thumb = "";
    }
  }

  return { base64, mimeType: "image/jpeg", previewUrl, thumb, width, height, name, bytes: blob.size };
}

/** Captura un fotograma del video de cámara como JPEG ≤1600 px. */
export async function captureVideoFrame(video: HTMLVideoElement, maxDim = MAX_DIM): Promise<{ blob: Blob; width: number; height: number }> {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) throw new Error("CAMERA_FRAME");
  const scale = Math.min(1, maxDim / Math.max(vw, vh));
  const cw = Math.max(1, Math.round(vw * scale));
  const ch = Math.max(1, Math.round(vh * scale));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("CAMERA_FRAME");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(video, 0, 0, cw, ch);
  const blob = await canvasToJpegBlob(canvas, JPEG_QUALITY);
  return { blob, width: cw, height: ch };
}
