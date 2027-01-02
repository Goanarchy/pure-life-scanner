"use client";

import { AnimatePresence, motion } from "motion/react";
import { Bell, Star, X } from "lucide-react";
import { LumiAvatar } from "./LumiAvatar";
import { usePrefs } from "@/components/providers";

export interface LumiCelebration {
  id: number;
  kind: "swap" | "good_scan";
  title: string;
  subtitle: string;
  stars: number;
  metrics: string[];
}

export function CelebrationToast({
  celebration,
  onClose,
}: {
  celebration: LumiCelebration | null;
  onClose: () => void;
}) {
  const { lang } = usePrefs();
  const es = lang === "es";

  return (
    <AnimatePresence>
      {celebration && (
        <motion.div
          key={celebration.id}
          initial={{ opacity: 0, y: -36, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -28, scale: 0.94 }}
          transition={{ type: "spring", stiffness: 360, damping: 24 }}
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            top: "calc(env(safe-area-inset-top, 0px) + 72px)",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 96,
            width: "calc(100% - 28px)",
            maxWidth: 440,
            padding: "14px 16px",
            borderRadius: 22,
            background:
              celebration.kind === "swap"
                ? "linear-gradient(135deg, rgba(17,58,43,0.97) 0%, rgba(10,34,26,0.97) 100%)"
                : "linear-gradient(135deg, rgba(16,49,38,0.96) 0%, rgba(9,29,23,0.96) 100%)",
            border: "1.5px solid #5eff94",
            boxShadow: "0 18px 44px rgba(0,0,0,0.55), 0 0 28px -8px rgba(94,255,148,0.45)",
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div style={{ flexShrink: 0 }}>
            <LumiAvatar mood="celebrate" size={50} />
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 2 }}>
              {celebration.kind === "swap" && <Bell size={13} color="#ffdf6b" />}
              <span style={{ fontSize: 13.5, fontWeight: 800, color: "#5eff94" }}>
                {celebration.title}
              </span>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 3,
                  padding: "2px 8px",
                  borderRadius: 9999,
                  background: "rgba(255,223,107,0.18)",
                  border: "1px solid #ffdf6b",
                  color: "#ffdf6b",
                  fontSize: 11,
                  fontWeight: 800,
                }}
              >
                <Star size={11} fill="#ffdf6b" /> +{celebration.stars}
              </span>
            </div>

            <div style={{ fontSize: 12.5, lineHeight: 1.4, color: "#f8fffb" }}>
              {celebration.subtitle}
            </div>

            {celebration.metrics.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 7 }}>
                {celebration.metrics.map((m, i) => (
                  <span
                    key={i}
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 9999,
                      background: "rgba(94,255,148,0.14)",
                      color: "#9ffec0",
                      border: "1px solid rgba(94,255,148,0.28)",
                    }}
                  >
                    {m}
                  </span>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={es ? "Cerrar" : "Close"}
            style={{
              width: 28,
              height: 28,
              borderRadius: 9999,
              border: "none",
              background: "rgba(255,255,255,0.08)",
              color: "#c4e4d8",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
              alignSelf: "flex-start",
            }}
          >
            <X size={14} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default CelebrationToast;
