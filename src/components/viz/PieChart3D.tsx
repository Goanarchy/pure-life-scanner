"use client";

import { useId } from "react";
import { motion } from "motion/react";

export interface PieSlice {
  label: string;
  value: number;
  color: string;
}

interface PieChartProps {
  slices: PieSlice[];
  /** Tamaño máximo del dona en px (se ajusta al contenedor). */
  size?: number;
  caption?: string;
  /** Texto central (por defecto el total). */
  centerLabel?: string;
  centerValue?: string;
}

/** Aclara/oscurece un hex para crear el degradado de cada segmento. */
function shade(hex: string, amt: number): string {
  const m = hex.replace("#", "");
  const num = parseInt(m.length === 3 ? m.split("").map((c) => c + c).join("") : m, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 255) + amt));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 255) + amt));
  const b = Math.min(255, Math.max(0, (num & 255) + amt));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

/**
 * PieChart — dona estática y bien enmarcada, con degradado por segmento y
 * relieve sutil. Sin 3D ni rotación: siempre cabe en el ancho disponible.
 */
export function PieChart({ slices, size = 168, caption, centerLabel, centerValue }: PieChartProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const visible = slices.filter((s) => s.value > 0);
  const total = visible.reduce((s, x) => s + x.value, 0);

  if (total === 0) return null;

  const R = 42;
  const C = 2 * Math.PI * R;
  let acc = 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, width: "100%" }}>
      <div style={{ position: "relative", width: "100%", maxWidth: size, aspectRatio: "1 / 1" }}>
        <svg viewBox="0 0 100 100" style={{ width: "100%", height: "100%", display: "block" }} role="img" aria-label="Distribución">
          <defs>
            {visible.map((s, i) => (
              <linearGradient key={i} id={`${uid}-g${i}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={shade(s.color, 34)} />
                <stop offset="100%" stopColor={shade(s.color, -26)} />
              </linearGradient>
            ))}
            <filter id={`${uid}-shadow`} x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="1.6" stdDeviation="1.6" floodColor="#000000" floodOpacity="0.45" />
            </filter>
          </defs>

          {/* pista de fondo */}
          <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(248,255,251,0.07)" strokeWidth="13" />

          <g transform="rotate(-90 50 50)" filter={`url(#${uid}-shadow)`}>
            {visible.map((s, i) => {
              const frac = s.value / total;
              const dash = frac * C;
              const el = (
                <circle
                  key={i}
                  cx="50"
                  cy="50"
                  r={R}
                  fill="none"
                  stroke={`url(#${uid}-g${i})`}
                  strokeWidth="13"
                  strokeLinecap="butt"
                  strokeDasharray={`${Math.max(dash - 1.2, 0.4)} ${C - Math.max(dash - 1.2, 0.4)}`}
                  strokeDashoffset={-acc}
                />
              );
              acc += dash;
              return el;
            })}
          </g>

          {/* realce interior */}
          <circle cx="50" cy="50" r={R - 8.5} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
        </svg>

        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <span className="pls-display" style={{ fontSize: size * 0.2, fontWeight: 800, color: "#f8fffb", lineHeight: 1 }}>
            {centerValue ?? total}
          </span>
          {centerLabel ? (
            <span style={{ fontSize: size * 0.07, fontWeight: 700, color: "#8ab9a8", marginTop: 2 }}>{centerLabel}</span>
          ) : null}
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "6px 14px" }}>
        {visible.map((s, i) => (
          <motion.span
            key={s.label}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "#c4e4d8" }}
          >
            <span style={{ width: 9, height: 9, borderRadius: 3, background: s.color }} />
            {s.label}
            <span className="pls-mono" style={{ color: "#f8fffb", fontWeight: 700 }}>
              {Math.round((s.value / total) * 100)}%
            </span>
          </motion.span>
        ))}
      </div>

      {caption ? <div style={{ fontSize: 11, color: "#8ab9a8", textAlign: "center" }}>{caption}</div> : null}
    </div>
  );
}

/** Alias histórico. */
export const PieChart3D = PieChart;

export default PieChart;
