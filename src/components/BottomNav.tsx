"use client";

import { motion } from "motion/react";
import { Home, History, ScanLine } from "lucide-react";

export type NavKey = "home" | "history";

interface BottomNavProps {
  active: NavKey;
  onHome: () => void;
  onScan: () => void;
  onHistory: () => void;
  historyCount?: number;
}

/**
 * Dock inferior simétrico: Inicio a la izquierda, HISTORIA a la derecha y el
 * botón de foto (FAB) centrado en su muesca. Barra sólida con hairline superior,
 * sin píldora flotada ni grupos desordenados.
 */
export function BottomNav({ active, onHome, onScan, onHistory, historyCount = 0 }: BottomNavProps) {
  const slot = (on: boolean): React.CSSProperties => ({
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    flex: 1,
    padding: "8px 0 6px",
    border: "none",
    background: "transparent",
    color: on ? "#5eff94" : "#7fa99a",
    fontSize: 10.5,
    fontWeight: 700,
    letterSpacing: "0.05em",
    cursor: "pointer",
    position: "relative",
  });

  return (
    <div
      style={{
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 70,
        display: "flex",
        alignItems: "stretch",
        justifyContent: "space-between",
        paddingTop: 6,
        paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 8px)",
        paddingLeft: 24,
        paddingRight: 24,
        background: "linear-gradient(180deg, rgba(10,31,26,0.97) 0%, rgba(7,22,18,0.99) 100%)",
        borderTop: "1px solid rgba(94,255,148,0.14)",
        boxShadow: "0 -14px 34px -18px rgba(0,0,0,0.8)",
      }}
    >
      <button type="button" onClick={onHome} style={slot(active === "home")} aria-label="Inicio">
        <Home size={21} strokeWidth={2} />
        <span>Inicio</span>
      </button>

      {/* Muesca central para la foto */}
      <div style={{ width: 88, flexShrink: 0, position: "relative" }}>
        <motion.button
          type="button"
          onClick={onScan}
          whileTap={{ scale: 0.92 }}
          aria-label="Escanear"
          style={{
            position: "absolute",
            left: "50%",
            top: -26,
            transform: "translateX(-50%)",
            width: 66,
            height: 66,
            borderRadius: 9999,
            border: "4px solid #071612",
            background: "linear-gradient(135deg, #6dff9f, #2fd07a)",
            boxShadow: "0 14px 30px -10px rgba(94,255,148,0.7), inset 0 1px 0 rgba(255,255,255,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#05230f",
            cursor: "pointer",
          }}
        >
          <ScanLine size={27} strokeWidth={2.4} />
        </motion.button>
      </div>

      <button type="button" onClick={onHistory} style={slot(active === "history")} aria-label="Historial">
        <History size={21} strokeWidth={2} />
        {historyCount > 0 && (
          <span
            style={{
              position: "absolute",
              top: 4,
              right: "26%",
              minWidth: 16,
              height: 16,
              borderRadius: 9999,
              background: "#5eff94",
              color: "#062815",
              fontSize: 9,
              fontWeight: 800,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "0 4px",
            }}
          >
            {historyCount > 9 ? "9+" : historyCount}
          </span>
        )}
        <span>Historial</span>
      </button>
    </div>
  );
}

export default BottomNav;
