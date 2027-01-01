"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Camera,
  Flashlight,
  FlashlightOff,
  SwitchCamera,
  X,
  ChevronUp,
  ChevronDown,
  Check,
  AlertCircle,
  Images,
} from "lucide-react";
import { Button, Modal } from "./UI";
import type { RequestedAngle } from "@/lib/contracts/schemas";

interface CameraViewProps {
  open: boolean;
  onClose: () => void;
  onCapture: (blob: Blob, barcode: string | null) => void | Promise<void>;
  onUpload: (files: File[]) => void;
  guided?: RequestedAngle | null;
  busy?: boolean;
}

const GUIDE_LABELS: Record<string, string> = {
  front_of_pack: "Frente del envase",
  nutrition_facts: "Tabla nutricional",
  ingredients_list: "Lista de ingredientes",
  barcode: "Código de barras",
  back_of_pack: "Parte trasera",
  side_panel: "Panel lateral",
  other: "Producto",
};

type DetectorLike = {
  detect: (source: HTMLCanvasElement) => Promise<Array<{ rawValue: string }>>;
};

function createDetector(): DetectorLike | null {
  const w = window as unknown as {
    BarcodeDetector?: new (options: { formats: string[] }) => DetectorLike;
  };
  if (typeof w.BarcodeDetector !== "function") return null;
  try {
    return new w.BarcodeDetector({
      formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39"],
    });
  } catch {
    return null;
  }
}

export function CameraView({
  open,
  onClose,
  onCapture,
  onUpload,
  guided = null,
  busy = false,
}: CameraViewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<DetectorLike | null>(null);
  const lastCodeRef = useRef<string | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  const [ready, setReady] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [torch, setTorch] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [foundCode, setFoundCode] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    lastCodeRef.current = null;
    setFoundCode(null);
    setReady(false);
    setTorch(false);
    setZoom(1);
  }, []);

  const startCamera = useCallback(async () => {
    setError(null);
    setPermissionDenied(false);
    setReady(false);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw Object.assign(new Error("unsupported"), { name: "NotSupportedError" });
      }
      // Calidad siempre alta: probamos resoluciones de mayor a menor y nos
      // quedamos con la primera que acepte el dispositivo. Los errores de
      // permiso se propagan; el resto baja de nivel.
      const tiers: { width: number; height: number }[] = [
        { width: 3840, height: 2160 },
        { width: 2560, height: 1440 },
        { width: 1920, height: 1080 },
      ];
      let stream: MediaStream | null = null;
      for (const tier of tiers) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facingMode },
              width: { ideal: tier.width },
              height: { ideal: tier.height },
              frameRate: { ideal: 30 },
            },
            audio: false,
          });
          break;
        } catch (err) {
          const name = (err as Error).name;
          if (name === "NotAllowedError" || name === "PermissionDeniedError") throw err;
          // OverconstrainedError / NotSupportedError → probar siguiente nivel.
        }
      }
      if (!stream) {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode } },
          audio: false,
        });
      }
      // Enfoque continuo para que la etiqueta se lea nítida siempre.
      const track = stream.getVideoTracks()[0];
      const caps = track?.getCapabilities?.() as MediaTrackCapabilities & {
        focusMode?: string[];
      };
      if (track && caps?.focusMode?.includes("continuous")) {
        await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => undefined);
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        try {
          await video.play();
        } catch {
          /* autoplay guard */
        }
      }
      setReady(true);

      if (scanTimerRef.current !== null) window.clearInterval(scanTimerRef.current);
      if (!detectorRef.current) detectorRef.current = createDetector();
      scanTimerRef.current = window.setInterval(() => {
        const det = detectorRef.current;
        const v = videoRef.current;
        const c = canvasRef.current;
        if (!det || !v || !c || v.readyState !== 4 || lastCodeRef.current) return;
        try {
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          const ctx = c.getContext("2d", { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(v, 0, 0, c.width, c.height);
          void det.detect(c)
            .then((codes) => {
              const value = codes?.[0]?.rawValue;
              if (value && !lastCodeRef.current) {
                lastCodeRef.current = value;
                setFoundCode(value);
                navigator.vibrate?.(40);
              }
            })
            .catch(() => undefined);
        } catch {
          /* frame skipped */
        }
      }, 350);
    } catch (err) {
      const e = err as Error;
      if (e.name === "NotAllowedError" || e.name === "PermissionDeniedError") {
        setPermissionDenied(true);
      } else if (e.name === "NotSupportedError") {
        setError("Este navegador no permite usar la cámara.");
      } else {
        setError("No se pudo abrir la cámara. Ciérrala desde otras apps e inténtalo otra vez.");
      }
    }
  }, [facingMode]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    void startCamera();
    return () => stopCamera();
  }, [open, startCamera, stopCamera]);

  useEffect(() => {
    if (!open) return;
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const caps = track.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean };
    if (!caps?.torch) {
      if (torch) setTorch(false);
      return;
    }
    const constraint = { torch } as unknown as MediaTrackConstraintSet;
    track.applyConstraints({ advanced: [constraint] }).catch(() => setTorch(false));
  }, [torch, open, ready]);

  useEffect(() => {
    if (!open || zoom === 1) return;
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const caps = track.getCapabilities?.() as MediaTrackCapabilities & { zoom?: { min: number; max: number } };
    if (!caps?.zoom) return;
    const value = Math.min(Math.max(zoom, caps.zoom.min), caps.zoom.max);
    const zoomConstraint = { zoom: value } as unknown as MediaTrackConstraintSet;
    track.applyConstraints({ advanced: [zoomConstraint] }).catch(() => undefined);
  }, [zoom, open, ready]);

  const capturePhoto = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || busy || video.readyState !== 4) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (facingMode === "user") {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    navigator.vibrate?.(18);
    setFlash(true);
    window.setTimeout(() => setFlash(false), 220);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        try {
          void Promise.resolve(onCapture(blob, lastCodeRef.current)).catch(() => undefined);
        } catch {
          /* el flujo superior ya mostró el aviso */
        }
      },
      "image/jpeg",
      0.95
    );
  }, [busy, facingMode, onCapture]);

  const flipCamera = useCallback(() => {
    stopCamera();
    setFacingMode((prev) => (prev === "environment" ? "user" : "environment"));
  }, [stopCamera]);

  const pickFiles = useCallback(
    (files: File[]) => {
      if (files.length > 0) onUpload(files);
    },
    [onUpload]
  );

  if (!open) return null;

  const guideRatio =
    guided === "barcode" ? "3 / 1" : guided === "nutrition_facts" ? "4 / 3" : "1 / 1";
  const guideHint =
    guided === "barcode"
      ? "Alinea el código de barras"
      : guided === "nutrition_facts"
        ? "Captura la tabla completa"
        : guided === "ingredients_list"
          ? "Texto legible, sin reflejos"
          : "Encuadra el producto";
  const guidedLabel = guided ? GUIDE_LABELS[guided] || "Producto" : "Apunta al producto";

  return (
    <AnimatePresence>
      <motion.div
        key="camera"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 90,
          background: "#061512",
          display: "flex",
          flexDirection: "column",
          overscrollBehavior: "contain",
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          multiple
          style={{ display: "none" }}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []).filter((f) =>
              f.type.startsWith("image/")
            );
            e.target.value = "";
            pickFiles(files);
          }}
        />

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            padding: "calc(env(safe-area-inset-top, 0px) + 12px) 14px 12px",
            background: "linear-gradient(180deg, rgba(6,21,18,0.92), rgba(6,21,18,0))",
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            zIndex: 3,
          }}
        >
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Cerrar cámara">
            <X size={20} strokeWidth={2} />
          </Button>

          <div style={{ flex: 1, textAlign: "center", minWidth: 0 }}>
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: "#5eff94",
              }}
            >
              Escáner
            </div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: "#f8fffb",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {guidedLabel}
            </div>
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            <Button
              variant={torch ? "primary" : "ghost"}
              size="sm"
              onClick={() => setTorch((t) => !t)}
              aria-label={torch ? "Apagar linterna" : "Encender linterna"}
            >
              {torch ? <Flashlight size={18} strokeWidth={2} /> : <FlashlightOff size={18} strokeWidth={2} />}
            </Button>
            <Button variant="ghost" size="sm" onClick={flipCamera} aria-label="Cambiar cámara">
              <SwitchCamera size={18} strokeWidth={2} />
            </Button>
          </div>
        </div>

        <div style={{ position: "absolute", inset: 0, background: "#000", overflow: "hidden" }}>
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: facingMode === "user" ? "scaleX(-1)" : "none",
              opacity: ready ? 1 : 0,
              transition: "opacity 240ms ease",
            }}
          />
          <canvas ref={canvasRef} style={{ display: "none" }} />

          {!ready && !error && !permissionDenied && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 12,
                color: "#8ab9a8",
                fontSize: 14,
                fontWeight: 600,
              }}
            >
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 9999,
                  border: "3px solid rgba(94,255,148,0.25)",
                  borderTopColor: "#5eff94",
                  animation: "pls-spin 0.9s linear infinite",
                }}
              />
              Abriendo cámara...
            </div>
          )}


          <AnimatePresence>
            {foundCode && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                style={{
                  position: "absolute",
                  left: "50%",
                  bottom: 24,
                  transform: "translateX(-50%)",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  background: "rgba(94,255,148,0.16)",
                  border: "1px solid #5eff94",
                  color: "#5eff94",
                  fontSize: 13,
                  fontWeight: 700,
                  padding: "8px 16px",
                  borderRadius: 9999,
                  maxWidth: "88%",
                }}
              >
                <Check size={16} strokeWidth={2.5} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                  Código {foundCode}
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          <div
            style={{
              position: "absolute",
              right: 12,
              top: "50%",
              transform: "translateY(-50%)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
              zIndex: 4,
            }}
          >
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setZoom((z) => Math.min(z + 0.5, 4))}
              disabled={zoom >= 4}
              aria-label="Acercar"
              style={{ background: "rgba(6,21,18,0.7)", borderRadius: 9999, width: 40, padding: 0 }}
            >
              <ChevronUp size={18} strokeWidth={2.5} />
            </Button>
            <div
              style={{
                textAlign: "center",
                fontSize: 11,
                fontWeight: 700,
                color: "#f8fffb",
                background: "rgba(6,21,18,0.7)",
                borderRadius: 9999,
                padding: "3px 8px",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {zoom.toFixed(1)}x
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setZoom((z) => Math.max(z - 0.5, 1))}
              disabled={zoom <= 1}
              aria-label="Alejar"
              style={{ background: "rgba(6,21,18,0.7)", borderRadius: 9999, width: 40, padding: 0 }}
            >
              <ChevronDown size={18} strokeWidth={2.5} />
            </Button>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            padding: "16px 24px calc(env(safe-area-inset-bottom, 0px) + 18px)",
            background: "linear-gradient(0deg, rgba(6,21,18,0.96), rgba(6,21,18,0))",
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 3,
          }}
        >
          <Button
            variant="ghost"
            size="md"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Elegir foto de la galería"
            style={{ flexDirection: "column", gap: 4, fontSize: 10, fontWeight: 700, minWidth: 64 }}
          >
            <Images size={22} strokeWidth={2} />
            Galería
          </Button>

          <button
            onClick={capturePhoto}
            disabled={busy || !ready}
            aria-label="Capturar"
            style={{
              width: 74,
              height: 74,
              borderRadius: 9999,
              border: "4px solid #f8fffb",
              background: busy ? "rgba(94,255,148,0.4)" : "#5eff94",
              boxShadow: "0 8px 28px -10px rgba(94,255,148,0.8)",
              cursor: busy || !ready ? "not-allowed" : "pointer",
              opacity: busy || !ready ? 0.6 : 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#062815",
              touchAction: "manipulation",
            }}
          >
            <Camera size={28} strokeWidth={2.5} />
          </button>

          <div style={{ minWidth: 64, textAlign: "center" }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: "#8ab9a8", letterSpacing: "0.06em" }}>
              {busy ? "PROCESANDO" : "LISTO"}
            </div>
          </div>
        </div>

        {/* Destello del obturador */}
        <AnimatePresence>
          {flash && (
            <motion.div
              key="flash"
              initial={{ opacity: 0.85 }}
              animate={{ opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              style={{ position: "absolute", inset: 0, background: "#ffffff", zIndex: 8, pointerEvents: "none" }}
            />
          )}
        </AnimatePresence>

        <Modal
          open={permissionDenied}
          onClose={onClose}
          title="Permiso de cámara requerido"
          size="md"
        >
          <div style={{ textAlign: "center", padding: "8px 4px 4px" }}>
            <AlertCircle size={44} style={{ color: "#ff5e6b", marginBottom: 14 }} />
            <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 8, color: "#f8fffb" }}>
              No se puede usar la cámara
            </h3>
            <p style={{ color: "#c4e4d8", lineHeight: 1.6, marginBottom: 18, fontSize: 14 }}>
              Pure Life necesita el permiso de cámara para escanear productos. Actívalo en
              Configuración &gt; Apps &gt; Pure Life &gt; Permisos y vuelve a intentarlo.
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <Button variant="secondary" onClick={onClose}>
                Ahora no
              </Button>
              <Button variant="primary" onClick={() => void startCamera()}>
                Reintentar
              </Button>
            </div>
          </div>
        </Modal>

        <Modal open={Boolean(error) && !permissionDenied} onClose={onClose} title="Cámara" size="md">
          <div style={{ textAlign: "center", padding: "8px 4px 4px" }}>
            <AlertCircle size={44} style={{ color: "#ff5e6b", marginBottom: 14 }} />
            <p style={{ color: "#c4e4d8", lineHeight: 1.6, marginBottom: 18, fontSize: 14 }}>
              {error}
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <Button variant="secondary" onClick={onClose}>
                Cerrar
              </Button>
              <Button variant="primary" onClick={() => void startCamera()}>
                Reintentar
              </Button>
            </div>
          </div>
        </Modal>
      </motion.div>
    </AnimatePresence>
  );
}

export default CameraView;
