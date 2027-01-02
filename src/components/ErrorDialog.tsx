"use client";

import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, X } from "lucide-react";
import { usePrefs } from "@/components/providers";
import { Button } from "./UI";
import type { ErrorEvent } from "@/lib/contracts/stream";

export function ErrorDialog({
  error,
  canRetry,
  hasResult,
  onRetry,
  onDismiss,
  onTryDemo,
}: {
  error: ErrorEvent | null;
  canRetry: boolean;
  hasResult: boolean;
  onRetry: () => void;
  onDismiss: () => void;
  onTryDemo: () => void;
}) {
  const { lang } = usePrefs();
  const isEs = lang === "es";
  const title = !error
    ? ""
    : error.code === "VISION_NOT_CONFIGURED"
      ? isEs ? "IA de fotos sin configurar" : "Photo AI not configured"
      : isEs ? "No pudimos leer esto" : "We couldn't read this";
  const body = !error
    ? ""
    : error.code === "VISION_NOT_CONFIGURED"
      ? isEs
        ? "El análisis por foto requiere GEMINI_API_KEY en el servidor (Vercel). Mientras tanto puedes escanear o escribir cualquier código de barras EAN/UPC o probar un ejemplo."
        : "Photo label analysis requires GEMINI_API_KEY on the server (Vercel). You can still look up any EAN/UPC barcode or try an example."
      : error.code === "NOT_FOUND"
        ? isEs
          ? "No encontramos este código de barras en OFF, UPCitemdb ni USDA. Toma una foto de la etiqueta."
          : "This barcode wasn't found in OFF, UPCitemdb, or USDA. Take a photo of the label."
        : error.code === "NO_IMAGE"
          ? isEs
            ? "Falta una foto para analizar."
            : "A photo is needed to analyze."
          : error.code === "NETWORK" || error.code === "VISION_NETWORK_ERROR"
            ? isEs
              ? "Hubo un problema de conexión. Intenta de nuevo."
              : "There was a connection issue. Please try again."
            : error.detail || (isEs ? "Prueba con una foto más clara y con buena luz." : "Try a clearer photo with good light.");

  return (
    <AnimatePresence>
      {error ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 95,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            padding: 16,
            background: "rgba(5,25,20,0.62)",
          }}
          onClick={onDismiss}
          role="alertdialog"
          aria-modal="true"
        >
          <motion.div
            initial={{ y: 24, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 520,
              borderRadius: 24,
              border: "1px solid rgba(248,255,251,0.14)",
              background: "linear-gradient(180deg, #17392f 0%, #122f27 100%)",
              boxShadow: "0 30px 70px -24px rgba(0,0,0,0.8)",
              padding: 20,
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14 }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                <span
                  style={{
                    width: 44,
                    height: 44,
                    flexShrink: 0,
                    borderRadius: 14,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "rgba(255,191,61,0.16)",
                    color: "#ffbf3d",
                  }}
                >
                  <AlertTriangle size={20} strokeWidth={2} />
                </span>
                <div>
                  <p style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em", color: "#f8fffb", margin: 0 }}>{title}</p>
                  <p style={{ marginTop: 6, fontSize: 13.5, lineHeight: 1.7, color: "#c4e4d8", margin: "6px 0 0" }}>{body}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Cerrar"
                style={{
                  width: 36,
                  height: 36,
                  flexShrink: 0,
                  borderRadius: 9999,
                  border: "1px solid rgba(248,255,251,0.14)",
                  background: "rgba(255,255,255,0.05)",
                  color: "#c4e4d8",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X size={16} strokeWidth={2} />
              </button>
            </div>

            <div style={{ marginTop: 18, display: "flex", flexWrap: "wrap", gap: 8 }}>
              {canRetry ? (
                <Button variant="primary" onClick={onRetry}>
                  {isEs ? "Intentar de nuevo" : "Try again"}
                </Button>
              ) : null}
              <Button variant="secondary" onClick={onTryDemo}>
                {isEs ? "Ver un ejemplo" : "See an example"}
              </Button>
              {hasResult ? (
                <Button variant="ghost" onClick={onDismiss}>
                  {isEs ? "Volver" : "Go back"}
                </Button>
              ) : null}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export default ErrorDialog;
