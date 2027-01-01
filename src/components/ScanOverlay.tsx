"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { X, Check, Sparkles, ShieldCheck, Loader2, ScanLine } from "lucide-react";
import { usePrefs } from "@/components/providers";
import type { StageId, StageStatus, PartialRadarEvent } from "@/lib/contracts/stream";
import { Button } from "./UI";

export interface StageProgress {
  status: StageStatus;
  detail?: string;
}

export type StageMap = Partial<Record<StageId, StageProgress>>;

export interface ScanState {
  mode: "live" | "demo";
  demoId?: string;
  previewUrl: string | null;
  count: number;
  adding: boolean;
}

const STAGE_LABELS: Record<string, { es: string; en: string }> = {
  decode: { es: "Leyendo", en: "Reading" },
  audit: { es: "Auditando", en: "Auditing" },
  glossary: { es: "Glosario", en: "Glossary" },
  radar: { es: "Radar", en: "Radar" },
};

const STAGE_ICONS: Record<string, ReactNode> = {
  decode: <ScanLine size={15} strokeWidth={2.2} />,
  audit: <ShieldCheck size={15} strokeWidth={2.2} />,
  glossary: <Loader2 size={15} strokeWidth={2.2} />,
  radar: <Sparkles size={15} strokeWidth={2.2} />,
};

const STAGE_ORDER: StageId[] = ["decode", "audit", "glossary", "radar"];

interface ScanOverlayProps {
  scanning: ScanState;
  stages: StageMap;
  partials: PartialRadarEvent[];
  onCancel: () => void;
}

export function ScanOverlay({ scanning, stages, partials, onCancel }: ScanOverlayProps) {
  const { lang } = usePrefs();
  const isEs = lang === "es";
  const done = STAGE_ORDER.filter((id) => stages[id]?.status === "done").length;
  const pct = Math.round((done / STAGE_ORDER.length) * 100);
  const activeId = STAGE_ORDER.find((id) => stages[id]?.status === "active");
  const activeLabel = activeId ? (isEs ? STAGE_LABELS[activeId].es : STAGE_LABELS[activeId].en) : isEs ? "Iniciando" : "Starting";

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 80,
        display: "flex",
        flexDirection: "column",
        background: "linear-gradient(180deg, rgba(6,21,18,0.97) 0%, rgba(8,28,23,0.97) 100%)",
      }}
      role="dialog"
      aria-modal="true"
      aria-label={isEs ? "Escaneando" : "Scanning"}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "calc(env(safe-area-inset-top, 0px) + 12px) 16px 10px",
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "#5eff94" }}>
          {isEs ? "Escaneando" : "Scanning"}
        </span>
        <Button variant="ghost" size="sm" onClick={onCancel} aria-label={isEs ? "Cancelar" : "Cancel"}>
          <X size={18} strokeWidth={2} />
        </Button>
      </div>

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 22,
          padding: "0 24px",
        }}
      >
        {/* Vista de la foto con línea de escaneo */}
        <div style={{ position: "relative", width: 150, height: 150 }}>
          <div
            style={{
              width: "100%",
              height: "100%",
              borderRadius: 30,
              overflow: "hidden",
              border: "1px solid rgba(94,255,148,0.4)",
              boxShadow: "0 22px 50px -20px rgba(0,0,0,0.85), 0 0 34px -10px rgba(94,255,148,0.35)",
              background: "#0f2a24",
            }}
          >
            {scanning.previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={scanning.previewUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
              <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#5eff94" }}>
                <ScanLine size={44} strokeWidth={1.8} />
              </div>
            )}
          </div>
          <div
            className="pls-scanline"
            style={{
              position: "absolute",
              left: 6,
              right: 6,
              height: 2,
              background: "linear-gradient(90deg, transparent, #5eff94, transparent)",
              boxShadow: "0 0 12px 2px rgba(94,255,148,0.6)",
            }}
          />
        </div>

        {/* Progreso determinado */}
        <div style={{ width: "100%", maxWidth: 300 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 650, color: "#f8fffb" }}>{activeLabel}…</span>
            <span className="pls-mono" style={{ fontSize: 12, fontWeight: 700, color: "#5eff94" }}>{pct}%</span>
          </div>
          <div style={{ height: 6, borderRadius: 9999, background: "rgba(248,255,251,0.1)", overflow: "hidden" }}>
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${Math.max(pct, 6)}%` }}
              transition={{ type: "spring", stiffness: 120, damping: 20 }}
              style={{ height: "100%", borderRadius: 9999, background: "linear-gradient(90deg, #2fd07a, #6dff9f)" }}
            />
          </div>
        </div>

        {/* Pills de etapa (horizontal, sin columnas) */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
          {STAGE_ORDER.map((id) => {
            const st = stages[id];
            const isDone = st?.status === "done";
            const isActive = st?.status === "active";
            return (
              <span
                key={id}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  borderRadius: 9999,
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: isDone ? "#05230f" : isActive ? "#5eff94" : "#7fa99a",
                  background: isDone ? "#5eff94" : isActive ? "rgba(94,255,148,0.14)" : "rgba(255,255,255,0.05)",
                  border: `1px solid ${isActive ? "rgba(94,255,148,0.5)" : "rgba(248,255,251,0.1)"}`,
                }}
              >
                {isDone ? <Check size={13} strokeWidth={3} /> : STAGE_ICONS[id]}
                {isEs ? STAGE_LABELS[id].es : STAGE_LABELS[id].en}
              </span>
            );
          })}
        </div>

        {partials.length > 0 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center", maxWidth: 320 }}>
            {partials.slice(-3).map((p, i) => (
              <span key={i} style={{ fontSize: 11, color: "#9fd8c2", background: "rgba(94,255,148,0.08)", border: "1px solid rgba(94,255,148,0.2)", borderRadius: 9999, padding: "4px 10px" }}>
                {p.count} {isEs ? "señales" : "signals"}
              </span>
            ))}
          </div>
        )}
      </div>

      <div style={{ height: "env(safe-area-inset-bottom, 0px)" }} />
    </motion.div>
  );
}

export default ScanOverlay;
