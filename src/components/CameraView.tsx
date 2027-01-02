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
import { createLiveBarcodeLoop } from "@/lib/client/barcode";
import type { RequestedAngle } from "@/lib/contracts/schemas";

interface CameraViewProps {
  open: boolean;
  onClose: () => void;
  onCapture: (blob: Blob, barcode: string | null) => void | Promise<void>;
  onUpload: (files: File[]) => void;
  onBarcodeLookup?: (barcode: string) => void;
  guided?: RequestedAngle | null;
  busy?: boolean;
  contextBanner?: string | null;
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

export function CameraView({
  open,
  onClose,
  onCapture,
  onUpload,
  onBarcodeLookup,
  guided = null,
  busy = false,
  contextBanner = null,
}: CameraViewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const stopBarcodeLoopRef = useRef<(() => void) | null>(null);
  const lastCodeRef = useRef<string | null>(null);

  const [ready, setReady] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [torch, setTorch] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [foundCode, setFoundCode] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);

  const stopCamera = useCallback(() => {
    if (stopBarcodeLoopRef.current) {
      stopBarcodeLoopRef.current();
      stopBarcodeLoopRef.current = null;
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

      if (stopBarcodeLoopRef.current) {
        stopBarcodeLoopRef.current();
        stopBarcodeLoopRef.current = null;
      }
      if (video) {
        stopBarcodeLoopRef.current = createLiveBarcodeLoop(
          video,
          (value) => {
            if (lastCodeRef.current !== value) {
              lastCodeRef.current = value;
              setFoundCode(value);
              navigator.vibrate?.(40);
            }
          },
          () => {
            lastCodeRef.current = null;
            setFoundCode(null);
          },
        );
      }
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
            display: "grid",
            gridTemplateColumns: "1fr auto 1fr",
            alignItems: "center",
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
          <div style={{ display: "flex", justifyContent: "flex-start" }}>
            <Button variant="ghost" size="sm" onClick={onClose} aria-label="Cerrar cámara">
              <X size={20} strokeWidth={2} />
            </Button>
          </div>

          <div style={{ textAlign: "center", minWidth: 0 }}>
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: contextBanner ? "#ffdf6b" : "#5eff94",
              }}
            >
              {contextBanner ? "Modo carrito" : "Escáner"}
            </div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: "#f8fffb",
                whiteSpace: "nowrap",
              }}
            >
              {guidedLabel}
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 4 }}>
            <Button
              variant={torch ? "primary" : "ghost"}
              size="sm"
              onClick={() => setTorch((t) => !t)}
              aria-label={torch ? "Apagar linterna" : "Encender linterna"}
              style={{ padding: "0 8px" }}
            >
              {torch ? <Flashlight size={18} strokeWidth={2} /> : <FlashlightOff size={18} strokeWidth={2} />}
            </Button>
            <Button variant="ghost" size="sm" onClick={flipCamera} aria-label="Cambiar cámara" style={{ padding: "0 8px" }}>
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


          {/* Banner contextual claro cuando reemplazas o añades al carrito */}
          {contextBanner && (
            <div
              style={{
                position: "absolute",
                top: "calc(env(safe-area-inset-top, 0px) + 64px)",
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 5,
                maxWidth: "90%",
                padding: "7px 14px",
                borderRadius: 9999,
                background: "rgba(10,31,26,0.92)",
                border: "1px solid #ffdf6b",
                color: "#ffdf6b",
                fontSize: 12,
                fontWeight: 700,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                boxShadow: "0 6px 20px rgba(0,0,0,0.45)",
              }}
            >
              {contextBanner}
            </div>
          )}

          {/* Retícula centrada de encuadre */}
          {ready && !error && !permissionDenied && (
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                left: "50%",
                top: "48%",
                transform: "translate(-50%, -50%)",
                width: "76%",
                maxWidth: 320,
                aspectRatio: guideRatio,
                borderRadius: 22,
                border: foundCode ? "2px solid #5eff94" : "1.5px solid rgba(248,255,251,0.45)",
                boxShadow: "0 0 0 9999px rgba(6,21,18,0.28)",
                pointerEvents: "none",
                transition: "border-color 180ms ease",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: "50%",
                  bottom: -30,
                  transform: "translateX(-50%)",
                  whiteSpace: "nowrap",
                  fontSize: 12,
                  fontWeight: 650,
                  color: "#f8fffb",
                  textShadow: "0 1px 6px rgba(0,0,0,0.8)",
                }}
              >
                {guideHint}
              </div>
            </div>
          )}

          <AnimatePresence>
            {foundCode && (
              <motion.button
                type="button"
                onClick={() => {
                  if (onBarcodeLookup) {
                    onBarcodeLookup(foundCode);
                  }
                }}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                style={{
                  position: "absolute",
                  left: "50%",
                  bottom: 132,
                  transform: "translateX(-50%)",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  background: "rgba(10,31,26,0.92)",
                  border: "1.5px solid #5eff94",
                  color: "#5eff94",
                  fontSize: 13,
                  fontWeight: 700,
                  padding: "10px 18px",
                  borderRadius: 9999,
                  maxWidth: "88%",
                  zIndex: 6,
                  cursor: onBarcodeLookup ? "pointer" : "default",
                  boxShadow: "0 10px 26px rgba(0,0,0,0.5)",
                }}
              >
                <Check size={16} strokeWidth={2.5} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {onBarcodeLookup ? `Ver producto ${foundCode}` : `Código ${foundCode}`}
                </span>
              </motion.button>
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
            display: "grid",
            gridTemplateColumns: "1fr auto 1fr",
            alignItems: "center",
            gap: 12,
            padding: "16px 24px calc(env(safe-area-inset-bottom, 0px) + 20px)",
            background: "linear-gradient(0deg, rgba(6,21,18,0.96), rgba(6,21,18,0))",
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 3,
          }}
        >
          <div style={{ display: "flex", justifyContent: "flex-start" }}>
            <Button
              variant="ghost"
              size="md"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Elegir foto de la galería"
              style={{ flexDirection: "column", gap: 4, fontSize: 10, fontWeight: 700, padding: "6px 10px" }}
            >
              <Images size={22} strokeWidth={2} />
              Galería
            </Button>
          </div>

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
              padding: 0,
            }}
          >
            <Camera size={28} strokeWidth={2.5} />
          </button>

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: ready ? "#5eff94" : "#8ab9a8", letterSpacing: "0.06em" }}>
              {busy ? "PROCESANDO" : ready ? "LISTO" : "INICIANDO"}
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
