"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ScanLine, Leaf } from "lucide-react";

interface IntroSplashProps {
  /** Se oculta de inmediato (por ejemplo, al abrir la cámara). */
  hidden?: boolean;
  /** Cuánto tarda en desaparecer si nadie interactúa. */
  autoHideMs?: number;
}

/**
 * Pantalla de bienvenida. Se desvanece sola, al tocarla o al abrir la cámara.
 * Solo se muestra una vez por sesión para no molestar en cada visita.
 */
export function IntroSplash({ hidden = false, autoHideMs = 1600 }: IntroSplashProps) {
  const [seen, setSeen] = useState(true);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let stored = false;
    try {
      stored = sessionStorage.getItem("pls.intro.seen") === "1";
    } catch {
      stored = false;
    }
    setSeen(stored);
    if (!stored) setVisible(true);
  }, []);

  const dismiss = () => {
    setVisible(false);
    try {
      sessionStorage.setItem("pls.intro.seen", "1");
    } catch {
      /* almacenamiento no disponible */
    }
  };

  useEffect(() => {
    if (!visible || hidden) return;
    const timer = window.setTimeout(dismiss, autoHideMs);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, hidden, autoHideMs]);

  useEffect(() => {
    if (hidden && visible) dismiss();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hidden]);

  if (seen && !visible) return null;

  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          key="intro"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          onClick={dismiss}
          role="status"
          aria-label="Pure Life Scanner"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 200,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 18,
            background: "radial-gradient(circle at 50% 28%, #14453a 0%, #0a1f1a 62%)",
            cursor: "pointer",
          }}
        >
          <motion.div
            initial={{ scale: 0.82, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 220, damping: 18 }}
            style={{
              position: "relative",
              width: 104,
              height: 104,
              borderRadius: 28,
              background: "linear-gradient(140deg, #5eff94 0%, #2fd07a 100%)",
              boxShadow: "0 20px 48px -18px rgba(94,255,148,0.65)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ScanLine size={52} strokeWidth={2.2} style={{ color: "#062815" }} />
            <span
              style={{
                position: "absolute",
                right: -8,
                bottom: -8,
                width: 38,
                height: 38,
                borderRadius: 9999,
                background: "#0f2a24",
                border: "2px solid #5eff94",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Leaf size={18} strokeWidth={2.4} style={{ color: "#5eff94" }} />
            </span>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15, duration: 0.4 }}
            style={{ textAlign: "center" }}
          >
            <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-0.02em", color: "#f8fffb" }}>
              Pure Life
            </div>
            <div style={{ marginTop: 6, fontSize: 14, fontWeight: 500, color: "#9fd8c2" }}>
              Escanea y entiende qué comes
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.4, duration: 0.4 }}
            style={{
              width: 120,
              height: 4,
              borderRadius: 9999,
              background: "rgba(248,255,251,0.14)",
              overflow: "hidden",
            }}
          >
            <motion.div
              initial={{ width: "8%" }}
              animate={{ width: "100%" }}
              transition={{ duration: autoHideMs / 1000, ease: "easeInOut" }}
              style={{ height: "100%", background: "#5eff94", borderRadius: 9999 }}
            />
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export default IntroSplash;
