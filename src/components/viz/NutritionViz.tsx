"use client";

/**
 * NutritionViz — Suite de visualización premium para la pestaña de nutrición.
 *
 * Reglas de compatibilidad (Chrome Android ya se rompió una vez):
 *  - PROHIBIDO color-mix(), oklch(), @layer, backdrop-filter y hex de 8 dígitos.
 *  - Solo estilos inline (React.CSSProperties) o atributos SVG.
 *  - Solo se animan transform / opacity / stroke-dashoffset (pathLength).
 *  - Se respeta prefers-reduced-motion vía el helper existente.
 *
 * Paleta oscura: fondo transparente (hereda #0a1f1a), texto #f8fffb,
 * muted #8ab9a8, acento #5eff94.
 */

import { useEffect, useId, useState, type JSX } from "react";
import { motion } from "motion/react";
import {
  Bar,
  BarChart,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { prefersReducedMotion } from "@/lib/client/hooks";

/* ------------------------------------------------------------------ */
/*  Paleta semántica por tono                                          */
/* ------------------------------------------------------------------ */

/** Colores de un tono visual: principal, suave (fondos) y profundo (gradientes). */
interface VizTone {
  /** Color principal (barras, trazo, puntos). */
  main: string;
  /** Variante translúcida para fondos suaves y glow. */
  soft: string;
  /** Variante profunda para inicios de gradiente. */
  deep: string;
}

/**
 * Mapa de tonos semánticos. `tone` llega como string desde resultados de
 * análisis, por lo que el acceso siempre usa `getTone` con fallback seguro.
 */
const DIAL_TONES: Record<string, VizTone> = {
  botanical: { main: "#42f58a", soft: "rgba(66,245,138,0.16)", deep: "#1e9c55" },
  amber: { main: "#ffbf3d", soft: "rgba(255,191,61,0.16)", deep: "#c98a12" },
  crimson: { main: "#ff5e6b", soft: "rgba(255,94,107,0.16)", deep: "#c22e44" },
  cyan: { main: "#3dd6ff", soft: "rgba(61,214,255,0.16)", deep: "#1487b8" },
  coral: { main: "#ff8a5e", soft: "rgba(255,138,94,0.16)", deep: "#c25a2e" },
  indigo: { main: "#8a9bff", soft: "rgba(138,155,255,0.16)", deep: "#4a5ac2" },
  neutral: { main: "#8ab9a8", soft: "rgba(138,185,168,0.16)", deep: "#527a6c" },
};

/** Devuelve el tono pedido; si no existe en la paleta, cae en `neutral`. */
function getTone(tone: string): VizTone {
  return DIAL_TONES[tone] ?? DIAL_TONES["neutral"];
}

/** Colores de sentiment para la línea temporal del radar. */
const SENTIMENT_TONES: Record<"positive" | "neutral" | "negative" | "mixed", VizTone> = {
  positive: DIAL_TONES["botanical"],
  neutral: DIAL_TONES["neutral"],
  negative: DIAL_TONES["crimson"],
  mixed: DIAL_TONES["amber"],
};

/** Etiquetas en español de cada sentiment (para leyenda y tooltip). */
const SENTIMENT_LABELS: Record<"positive" | "neutral" | "negative" | "mixed", string> = {
  positive: "Positivo",
  neutral: "Neutro",
  negative: "Negativo",
  mixed: "Mixto",
};

/* ------------------------------------------------------------------ */
/*  Utilidades internas                                                */
/* ------------------------------------------------------------------ */

/**
 * Hook interno que lee prefers-reduced-motion después del montaje.
 * Es seguro para SSR (Next.js): el primer render asume movimiento permitido
 * y el efecto lo corrige en el cliente antes de disparar animaciones largas.
 */
function useReducedMotionPref(): boolean {
  const [reduced, setReduced] = useState<boolean>(false);
  useEffect(() => {
    setReduced(prefersReducedMotion());
  }, []);
  return reduced;
}

/**
 * Count-up numérico con requestAnimationFrame y easing cubic-out.
 * Con `reduced` salta directamente al valor final. Devuelve 0 si `target` es null.
 */
function useCountUp(target: number | null, durationMs: number, reduced: boolean): number {
  const [value, setValue] = useState<number>(0);

  useEffect(() => {
    if (target === null || !Number.isFinite(target)) {
      setValue(0);
      return;
    }
    if (reduced) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number): void => {
      const p = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3); // easeOutCubic
      setValue(target * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs, reduced]);

  return value;
}

/** Formatea un número en español con máximo 1 decimal (para cifras de nutrientes). */
const nfNumber = new Intl.NumberFormat("es", { maximumFractionDigits: 1 });

/** Formatea fechas ISO a formato corto español ("12 ene"). Tolera fechas inválidas. */
function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat("es", { day: "numeric", month: "short" }).format(d);
  } catch {
    return iso;
  }
}

/** Limita un número al rango [min, max]. */
function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/* ------------------------------------------------------------------ */
/*  1. ScoreDial — donut animado con score numérico                    */
/* ------------------------------------------------------------------ */

/** Props de {@link ScoreDial}. */
export interface ScoreDialProps {
  /** Puntuación 0–100; `null` indica que aún no hay resultado (muestra "—"). */
  score: number | null;
  /** Tono semántico: "botanical" | "amber" | "crimson" | "cyan" | "neutral" (tolera coral/indigo). */
  tone: string;
  /** Etiqueta corta bajo el número (p. ej. "Salud global"). */
  label?: string;
  /** Diámetro en px del dial. Por defecto 168. */
  size?: number;
}

/**
 * ScoreDial — Donut SVG animado (stroke-dashoffset) con count-up numérico.
 *
 * - Degradado de trazo con <linearGradient> (ids únicos vía useId).
 * - Glow suave detrás mediante un div con radial-gradient (sin backdrop-filter).
 * - Responsive: el SVG escala con `width: 100%` y `viewBox`.
 * - Respeta prefers-reduced-motion: sin transición ni count-up.
 */
export function ScoreDial({ score, tone, label, size = 168 }: ScoreDialProps): JSX.Element {
  const reduced = useReducedMotionPref();
  const palette = getTone(tone);
  const rawId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const gradId = `pls-dial-grad-${rawId}`;

  // Geometría del donut.
  const stroke = Math.max(10, Math.round(size * 0.085));
  const radius = (size - stroke) / 2;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = score === null ? 0 : clamp(score, 0, 100) / 100;

  // El trazo se dibuja en el segundo frame para que la transición CSS arranque desde 0.
  const [drawn, setDrawn] = useState<boolean>(false);
  useEffect(() => {
    if (reduced) {
      setDrawn(true);
      return;
    }
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setDrawn(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [reduced]);

  const count = useCountUp(score, 950, reduced);
  const display = score === null ? "—" : String(Math.round(count));

  const dashOffset = drawn || reduced ? circumference * (1 - progress) : circumference;

  return (
    <div
      role="img"
      aria-label={
        score === null
          ? "Puntuación aún no disponible"
          : `Puntuación: ${Math.round(score)} de 100${label ? `, ${label}` : ""}`
      }
      style={{ position: "relative", width: "100%", maxWidth: size, margin: "0 auto" }}
    >
      {/* Glow suave detrás del dial (radial-gradient, sin backdrop-filter). */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: "-8%",
          borderRadius: "50%",
          background: `radial-gradient(circle at 50% 50%, ${palette.soft} 0%, rgba(10,31,26,0) 68%)`,
          opacity: score === null ? 0.35 : 0.9,
        }}
      />

      <svg
        viewBox={`0 0 ${size} ${size}`}
        style={{ position: "relative", display: "block", width: "100%", height: "auto" }}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.deep} />
            <stop offset="100%" stopColor={palette.main} />
          </linearGradient>
        </defs>

        {/* Pista de fondo del donut. */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="rgba(138,185,168,0.14)"
          strokeWidth={stroke}
        />

        {/* Arco de progreso: animado solo por stroke-dashoffset. */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${center} ${center})`}
          style={{
            transition: reduced ? "none" : "stroke-dashoffset 950ms cubic-bezier(0.22, 0.61, 0.36, 1)",
          }}
        />
      </svg>

      {/* Número central + etiqueta. */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 2,
          pointerEvents: "none",
        }}
      >
        <span
          className="pls-display"
          style={{
            fontSize: Math.round(size * 0.27),
            fontWeight: 800,
            lineHeight: 1,
            color: score === null ? "#8ab9a8" : palette.main,
            fontVariantNumeric: "tabular-nums",
            letterSpacing: "-0.03em",
          }}
        >
          {display}
        </span>
        <span
          className="pls-mono"
          style={{
            fontSize: Math.max(10, Math.round(size * 0.075)),
            color: "#8ab9a8",
            letterSpacing: "0.02em",
          }}
        >
          {label ?? (score === null ? "sin datos" : "/ 100")}
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  2. NutrientBars — barras horizontales de nutrientes                */
/* ------------------------------------------------------------------ */

/** Semáforo nutricional de cada barra. */
export type NutrientBarTone = "low" | "moderate" | "high" | "positive";

/** Ítem de dato nutricional para {@link NutrientBars}. */
export interface NutrientBarItem {
  /** Clave estable del nutriente (p. ej. "sodium_mg"). */
  key: string;
  /** Etiqueta visible en español. */
  label: string;
  /** Valor numérico; `null` indica dato no extraído (muestra "—"). */
  value: number | null;
  /** Unidad a mostrar ("g", "mg", "kcal", …). */
  unit: string;
  /** Semáforo: tono de color de la barra. */
  tone: NutrientBarTone;
}

/** Props de {@link NutrientBars}. */
export interface NutrientBarsProps {
  /** Lista de nutrientes a graficar. */
  items: NutrientBarItem[];
}

/** Colores del semáforo nutricional (mismo criterio que SEMA_TONE_CLASS del proyecto). */
const NUTRIENT_TONES: Record<NutrientBarTone, VizTone> = {
  low: DIAL_TONES["botanical"],
  moderate: DIAL_TONES["amber"],
  high: DIAL_TONES["crimson"],
  positive: DIAL_TONES["botanical"],
};

/**
 * NutrientBars — Barras horizontales animadas con motion.
 *
 * - Escala relativa al máximo de la lista (evita barras diminutas).
 * - Solo anima transform (scaleX) y opacity, con transform-origin a la izquierda.
 * - Legible a 360px: grilla fija de 3 columnas con el valor en pls-mono.
 */
export function NutrientBars({ items }: NutrientBarsProps): JSX.Element {
  const reduced = useReducedMotionPref();

  // Máximo para la escala relativa (mínimo 1 para evitar división por cero).
  const max = items.reduce((acc, it) => (it.value !== null && it.value > acc ? it.value : acc), 0);
  const scale = max > 0 ? max : 1;

  if (items.length === 0) {
    return (
      <p className="pls-mono" style={{ color: "#8ab9a8", fontSize: 12, margin: 0 }}>
        Sin datos nutricionales
      </p>
    );
  }

  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
      {items.map((item, index) => {
        const palette = NUTRIENT_TONES[item.tone] ?? DIAL_TONES["neutral"];
        const pct = item.value === null ? 0 : clamp((Math.abs(item.value) / scale) * 100, 0, 100);

        return (
          <li
            key={item.key}
            style={{
              display: "grid",
              // Etiqueta | pista | valor: legible incluso en 360px de ancho.
              gridTemplateColumns: "minmax(84px, 1.15fr) minmax(90px, 2fr) auto",
              alignItems: "center",
              gap: 10,
            }}
          >
            <span
              title={item.label}
              style={{
                fontSize: 12.5,
                color: "#f8fffb",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                opacity: 0.92,
              }}
            >
              {item.label}
            </span>

            {/* Pista de fondo sutil. */}
            <div
              aria-hidden="true"
              style={{
                height: 8,
                borderRadius: 999,
                background: "rgba(138,185,168,0.10)",
                overflow: "hidden",
              }}
            >
              <motion.div
                initial={reduced ? { scaleX: 1, opacity: 1 } : { scaleX: 0, opacity: 0.4 }}
                animate={{ scaleX: 1, opacity: 1 }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { duration: 0.7, delay: 0.05 * index, ease: [0.22, 0.61, 0.36, 1] }
                }
                style={{
                  height: "100%",
                  width: `${pct}%`,
                  borderRadius: 999,
                  transformOrigin: "left center",
                  background: `linear-gradient(90deg, ${palette.deep} 0%, ${palette.main} 100%)`,
                  boxShadow: `0 0 10px ${palette.soft}`,
                }}
              />
            </div>

            <span
              className="pls-mono"
              style={{
                fontSize: 12,
                color: item.value === null ? "#8ab9a8" : palette.main,
                whiteSpace: "nowrap",
                fontVariantNumeric: "tabular-nums",
                textAlign: "right",
                minWidth: 58,
              }}
            >
              {item.value === null ? "—" : `${nfNumber.format(item.value)} ${item.unit}`}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/*  3. ScoreBreakdownChart — barras divergentes con recharts          */
/* ------------------------------------------------------------------ */

/** Ítem del desglose de puntuación para {@link ScoreBreakdownChart}. */
export interface ScoreBreakdownItem {
  /** Etiqueta visible (p. ej. "Nutrición"). */
  label: string;
  /** Puntos aportados; negativos restan. */
  points: number;
  /** Dimensión analítica a la que pertenece (p. ej. "nutrition", "additives"). */
  dimension: string;
}

/** Props de {@link ScoreBreakdownChart}. */
export interface ScoreBreakdownChartProps {
  /** Ítems del desglose (cada uno genera una barra). */
  items: ScoreBreakdownItem[];
}

/** Payload mínimo del tooltip personalizado (subconjunto tipado de recharts). */
interface VizTooltipEntry {
  payload: ScoreBreakdownItem;
}
interface VizTooltipProps {
  active?: boolean;
  payload?: VizTooltipEntry[];
}

/** Tooltip ligero y propio (sin backdrop-filter, tarjeta sólida translúcida). */
function VizBreakdownTooltip({ active, payload }: VizTooltipProps): JSX.Element | null {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  const positive = item.points >= 0;
  const color = positive ? "#42f58a" : "#ff5e6b";
  return (
    <div
      style={{
        background: "rgba(10,31,26,0.96)",
        border: "1px solid rgba(138,185,168,0.25)",
        borderRadius: 10,
        padding: "8px 10px",
        boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
        maxWidth: 220,
      }}
    >
      <div style={{ fontSize: 12, color: "#f8fffb", marginBottom: 2 }}>{item.label}</div>
      <div className="pls-mono" style={{ fontSize: 13, color, fontVariantNumeric: "tabular-nums" }}>
        {positive ? "+" : ""}
        {nfNumber.format(item.points)} pts
      </div>
      <div className="pls-mono" style={{ fontSize: 10.5, color: "#8ab9a8", marginTop: 2 }}>
        {item.dimension}
      </div>
    </div>
  );
}

/**
 * ScoreBreakdownChart — Gráfico de barras divergentes (recharts BarChart).
 *
 * - Positivo en verde botánico, negativo en carmesí, con eje cero (ReferenceLine).
 * - Layout vertical: una fila por dimensión, legible en pantallas estrechas.
 * - Animación nativa de recharts desactivada con prefers-reduced-motion.
 */
export function ScoreBreakdownChart({ items }: ScoreBreakdownChartProps): JSX.Element {
  const reduced = useReducedMotionPref();

  if (items.length === 0) {
    return (
      <p className="pls-mono" style={{ color: "#8ab9a8", fontSize: 12, margin: 0 }}>
        Sin desglose disponible
      </p>
    );
  }

  // Dominio simétrico alrededor de 0 con un 15% de margen.
  const maxAbs = items.reduce((acc, it) => Math.max(acc, Math.abs(it.points)), 1);
  const domain: [number, number] = [-maxAbs * 1.15, maxAbs * 1.15];

  const height = Math.max(140, items.length * 38 + 16);

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={items}
          layout="vertical"
          margin={{ top: 4, right: 14, bottom: 4, left: 0 }}
          barCategoryGap="32%"
        >
          <XAxis type="number" hide domain={domain} />
          <YAxis
            type="category"
            dataKey="label"
            width={96}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#8ab9a8", fontSize: 11 }}
          />
          {/* Eje cero visible como referencia. */}
          <ReferenceLine x={0} stroke="rgba(138,185,168,0.35)" strokeDasharray="3 3" />
          <Tooltip
            content={<VizBreakdownTooltip />}
            cursor={{ fill: "rgba(138,185,168,0.06)" }}
            wrapperStyle={{ outline: "none" }}
          />
          <Bar dataKey="points" radius={[3, 3, 3, 3]} maxBarSize={16} isAnimationActive={!reduced}>
            {items.map((item, index) => (
              <Cell
                key={`${item.label}-${index}`}
                fill={item.points >= 0 ? "#42f58a" : "#ff5e6b"}
                fillOpacity={0.92}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  4. RadarSpark — mini línea temporal de sentiment                   */
/* ------------------------------------------------------------------ */

/** Punto de sentiment para {@link RadarSpark}. */
export interface SentimentPoint {
  /** Fecha ISO del registro. */
  date: string;
  /** Sentiment detectado en esa fecha. */
  sentiment: "positive" | "neutral" | "negative" | "mixed";
}

/** Props de {@link RadarSpark}. */
export interface RadarSparkProps {
  /** Puntos ordenados cronológicamente (se ordenan internamente por seguridad). */
  points: SentimentPoint[];
}

/** Ancho/v alto del viewBox del sparkline (escala con width 100%). */
const SPARK_W = 320;
const SPARK_H = 64;

/**
 * RadarSpark — Mini timeline de sentiment para la pestaña radar.
 *
 * - Línea conectora animada (pathLength → stroke-dashoffset) y puntos de color.
 * - Los puntos aparecen con stagger (opacity + scale, con transform-box: fill-box).
 * - Etiquetas de primera/última fecha y leyenda compacta en español.
 * - Sin dependencias de layout: SVG con viewBox y width 100%.
 */
export function RadarSpark({ points }: RadarSparkProps): JSX.Element {
  const reduced = useReducedMotionPref();

  // Orden defensivo por fecha; los puntos no válidos se descartan.
  const sorted = [...points]
    .filter((p) => !Number.isNaN(new Date(p.date).getTime()))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  if (sorted.length === 0) {
    return (
      <p className="pls-mono" style={{ color: "#8ab9a8", fontSize: 12, margin: 0 }}>
        Sin registros de sentiment
      </p>
    );
  }

  const midY = SPARK_H / 2;
  // Distribución horizontal: un solo punto queda centrado.
  const xAt = (i: number): number =>
    sorted.length === 1 ? SPARK_W / 2 : 10 + (i / (sorted.length - 1)) * (SPARK_W - 20);

  const coords = sorted.map((p, i) => ({ point: p, x: xAt(i), y: midY }));
  const polyline = coords.map((c) => `${c.x},${c.y}`).join(" ");

  // Sentiments presentes, para la leyenda.
  const present = Array.from(new Set(sorted.map((p) => p.sentiment)));

  return (
    <div style={{ width: "100%" }}>
      <svg
        viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
        role="img"
        aria-label={`Línea temporal de sentiment con ${sorted.length} registros`}
        style={{ display: "block", width: "100%", height: "auto" }}
      >
        {/* Línea conectora tenue detrás de los puntos. */}
        <motion.polyline
          points={polyline}
          fill="none"
          stroke="rgba(138,185,168,0.35)"
          strokeWidth={1.5}
          strokeLinecap="round"
          initial={reduced ? { pathLength: 1 } : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={reduced ? { duration: 0 } : { duration: 0.8, ease: "easeOut" }}
        />

        {/* Puntos de color por sentiment, con stagger de entrada. */}
        {coords.map(({ point, x, y }, i) => {
          const palette = SENTIMENT_TONES[point.sentiment];
          return (
            <g key={`${point.date}-${i}`}>
              <title>{`${SENTIMENT_LABELS[point.sentiment]} — ${formatShortDate(point.date)}`}</title>
              {/* Halo suave (glow) sin filtros CSS. */}
              <circle cx={x} cy={y} r={8} fill={palette.soft} />
              <motion.circle
                cx={x}
                cy={y}
                r={4.5}
                fill={palette.main}
                stroke="rgba(10,31,26,0.9)"
                strokeWidth={1.5}
                style={{ transformBox: "fill-box", transformOrigin: "center" }}
                initial={reduced ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.3 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { duration: 0.4, delay: 0.15 + 0.05 * i, ease: "easeOut" }
                }
              />
            </g>
          );
        })}

        {/* Fechas extrema a extrema. */}
        <text x={10} y={SPARK_H - 3} fill="#8ab9a8" fontSize={9.5} className="pls-mono">
          {formatShortDate(sorted[0].date)}
        </text>
        {sorted.length > 1 && (
          <text x={SPARK_W - 10} y={SPARK_H - 3} textAnchor="end" fill="#8ab9a8" fontSize={9.5} className="pls-mono">
            {formatShortDate(sorted[sorted.length - 1].date)}
          </text>
        )}
      </svg>

      {/* Leyenda compacta en español. */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "4px 12px",
          marginTop: 6,
        }}
      >
        {present.map((s) => (
          <span
            key={s}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 10.5,
              color: "#8ab9a8",
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 7,
                height: 7,
                borderRadius: 999,
                background: SENTIMENT_TONES[s].main,
                display: "inline-block",
              }}
            />
            {SENTIMENT_LABELS[s]}
          </span>
        ))}
      </div>
    </div>
  );
}
