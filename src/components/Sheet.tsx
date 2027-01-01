"use client";

import { motion } from "motion/react";
import { X } from "lucide-react";
import { Button, Card } from "./UI";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  children: React.ReactNode;
}

export function Sheet({ open, onClose, title, eyebrow, children }: SheetProps) {
  if (!open) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 95,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        background: "rgba(5,25,20,0.62)",
      }}
    >
      <motion.div
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: "100%" }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: "100%" }}
        transition={{ type: "spring", stiffness: 400, damping: 30 }}
        style={{
          width: "100%",
          maxWidth: 520,
          maxHeight: "90vh",
          background: "#13332b",
          borderTopLeftRadius: 30,
          borderTopRightRadius: 30,
          border: "1px solid rgba(248,255,251,0.14)",
          boxShadow: "0 -24px 64px rgba(0,0,0,0.32)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div style={{
          padding: "16px 20px",
          borderBottom: "1px solid rgba(248,255,251,0.12)",
          display: "flex", alignItems: "center", justifyContent: "space-between",
        }}>
          <div>
            {eyebrow && (
              <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#5eff94", marginBottom: 4, display: "block" }}>
                {eyebrow}
              </span>
            )}
            <h2 style={{ fontSize: 18, fontWeight: 650, color: "#f8fffb" }}>{title}</h2>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Cerrar">
            <X size={18} strokeWidth={2} />
          </Button>
        </div>
        <div
          style={{
            width: 36,
            height: 4,
            borderRadius: 9999,
            background: "rgba(248,255,251,0.24)",
            margin: "10px auto 0",
            flexShrink: 0,
          }}
        />
        <div style={{ flex: 1, overflow: "auto", padding: "16px 20px calc(env(safe-area-inset-bottom, 0px) + 20px)" }}>
          {children}
        </div>
      </motion.div>
    </motion.div>
  );
}

export default Sheet;