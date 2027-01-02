"use client";

import { useMemo } from "react";
import { motion } from "motion/react";
import { ShoppingBasket, Trash2, RefreshCw, ScanLine, AlertTriangle, ChefHat, Plus, ArrowRight, CheckCircle2 } from "lucide-react";
import { Button, Card, Chip } from "./UI";
import { ProductImage } from "./ProductImage";
import { ScoreDial } from "@/components/viz/NutritionViz";
import type { BasketItem } from "./Supermarket";
import { usePrefs } from "@/components/providers";

interface CartViewProps {
  items: BasketItem[];
  onScan: () => void;
  onReplace: (id: string) => void;
  onRemove: (id: string) => void;
  onOpenItem?: (item: BasketItem) => void;
  onOpenRecipes?: () => void;
  onClear: () => void;
}

function bandOf(score: number | null): "good" | "warn" | "bad" {
  if (score === null) return "warn";
  if (score >= 70) return "good";
  if (score >= 40) return "warn";
  return "bad";
}

export function CartView({ items, onScan, onReplace, onRemove, onOpenItem, onOpenRecipes, onClear }: CartViewProps) {
  const { lang } = usePrefs();
  const es = lang === "es";

  const sorted = useMemo(
    () => [...items].sort((a, b) => (a.score ?? 999) - (b.score ?? 999)),
    [items],
  );

  const agg = useMemo(() => {
    const scores = items.map((i) => i.score).filter((s): s is number => s !== null);
    const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
    const good = items.filter((i) => bandOf(i.score) === "good").length;
    const warn = items.filter((i) => bandOf(i.score) === "warn").length;
    const bad = items.filter((i) => bandOf(i.score) === "bad").length;
    const highSugar = items.filter((i) => (i.sugars ?? 0) >= 15).length;
    const highSodium = items.filter((i) => (i.sodium ?? 0) >= 600).length;
    const harmful = items.reduce((a, b) => a + b.harmful, 0);
    return { avg, good, warn, bad, highSugar, highSodium, harmful };
  }, [items]);

  const total = Math.max(1, items.length);
  const avgTone = agg.avg === null ? "neutral" : agg.avg >= 70 ? "botanical" : agg.avg >= 40 ? "amber" : "crimson";

  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "18px 16px 120px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <div>
          <h1 className="pls-display" style={{ fontSize: 26, fontWeight: 780, color: "var(--ink)", margin: 0 }}>
            {es ? "Carrito del súper" : "Supermarket cart"}
          </h1>
          <p style={{ fontSize: 13, color: "var(--ink-faint)", margin: "2px 0 0" }}>
            {es
              ? "Cada producto escaneado se analiza en conjunto."
              : "Every scanned item is aggregated into one basket score."}
          </p>
        </div>
        {items.length > 0 && (
          <Button variant="ghost" size="sm" onClick={onClear} leftIcon={<Trash2 size={14} />}>
            {es ? "Vaciar" : "Clear"}
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <Card style={{ padding: "36px 20px", textAlign: "center" }}>
          <div
            style={{
              width: 60,
              height: 60,
              borderRadius: 18,
              margin: "0 auto 14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            <ShoppingBasket size={28} strokeWidth={2} />
          </div>
          <h2 className="pls-display" style={{ fontSize: 20, fontWeight: 720, color: "var(--ink)", margin: "0 0 8px" }}>
            {es ? "Tu carrito está vacío" : "Your cart is empty"}
          </h2>
          <p style={{ fontSize: 13.5, color: "var(--ink-muted)", maxWidth: 320, margin: "0 auto 20px" }}>
            {es
              ? "Escanea productos en el pasillo y mira el balance real de azúcar, sodio y aditivos de toda tu compra."
              : "Scan items in the aisle to track the real balance of sugar, sodium, and additives across your basket."}
          </p>
          <Button variant="primary" size="md" onClick={onScan} leftIcon={<ScanLine size={18} />}>
            {es ? "Escanear primer producto" : "Scan first product"}
          </Button>
        </Card>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Basket score summary card */}
          <Card elevated style={{ padding: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
              <div style={{ width: 108, flexShrink: 0 }}>
                <ScoreDial score={agg.avg} tone={avgTone} label={es ? "Promedio" : "Average"} size={108} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="pls-eyebrow" style={{ marginBottom: 4 }}>
                  {es ? `${items.length} productos en canasta` : `${items.length} items in basket`}
                </div>
                <div style={{ fontSize: 18, fontWeight: 750, color: "var(--ink)", marginBottom: 10 }}>
                  {agg.avg === null
                    ? es ? "Calculando…" : "Calculating…"
                    : agg.avg >= 70
                      ? es ? "Compra equilibrada" : "Balanced basket"
                      : agg.avg >= 40
                        ? es ? "Con margen de mejora" : "Room to improve"
                        : es ? "Conviene reemplazar varios" : "Consider swapping items"}
                </div>

                {/* Distribution stacked bar */}
                <div
                  aria-label="Distribution"
                  style={{
                    display: "flex",
                    height: 10,
                    borderRadius: 9999,
                    overflow: "hidden",
                    background: "var(--glass)",
                    gap: 2,
                  }}
                >
                  {agg.good > 0 && <div style={{ width: `${(agg.good / total) * 100}%`, background: "var(--botanical)" }} />}
                  {agg.warn > 0 && <div style={{ width: `${(agg.warn / total) * 100}%`, background: "var(--amber)" }} />}
                  {agg.bad > 0 && <div style={{ width: `${(agg.bad / total) * 100}%`, background: "var(--crimson)" }} />}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 8, fontSize: 11.5, color: "var(--ink-muted)" }}>
                  <span><strong style={{ color: "var(--botanical)" }}>{agg.good}</strong> {es ? "buenos" : "good"}</span>
                  <span><strong style={{ color: "var(--amber)" }}>{agg.warn}</strong> {es ? "moderados" : "moderate"}</span>
                  <span><strong style={{ color: "var(--crimson)" }}>{agg.bad}</strong> {es ? "evitar" : "avoid"}</span>
                </div>
              </div>
            </div>

            {(agg.highSugar > 0 || agg.highSodium > 0 || agg.harmful > 0) && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--stroke)" }}>
                {agg.highSugar > 0 && <Chip variant="warning" size="sm">{agg.highSugar} {es ? "altos en azúcar" : "high sugar"}</Chip>}
                {agg.highSodium > 0 && <Chip variant="warning" size="sm">{agg.highSodium} {es ? "altos en sodio" : "high sodium"}</Chip>}
                {agg.harmful > 0 && <Chip variant="danger" size="sm"><AlertTriangle size={12} /> {agg.harmful} {es ? "aditivos rojos" : "red-flag additives"}</Chip>}
              </div>
            )}

            {/* Acciones principales siempre visibles: Seguir escaneando + Cocinar */}
            <div style={{ display: "grid", gridTemplateColumns: onOpenRecipes ? "1fr 1fr" : "1fr", gap: 8, marginTop: 14 }}>
              <Button variant="primary" size="md" fullWidth onClick={onScan} leftIcon={<Plus size={16} strokeWidth={2.5} />}>
                {es ? "Escanear otro" : "Scan another"}
              </Button>
              {onOpenRecipes && (
                <Button variant="secondary" size="md" fullWidth onClick={onOpenRecipes} leftIcon={<ChefHat size={16} strokeWidth={2.2} />}>
                  {es ? "Cocinar" : "Cook"}
                </Button>
              )}
            </div>
          </Card>

          {/* Guía de siguiente paso para no perder continuidad */}
          {sorted[0] && sorted[0].score !== null && sorted[0].score < 50 ? (
            <Card
              style={{
                padding: "12px 14px",
                background: "rgba(255,191,61,0.1)",
                border: "1px solid rgba(255,191,61,0.35)",
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 10.5, fontWeight: 750, letterSpacing: "0.07em", textTransform: "uppercase", color: "#ffbf3d" }}>
                  {es ? "Siguiente paso recomendado" : "Recommended next step"}
                </div>
                <div style={{ fontSize: 13, fontWeight: 680, color: "var(--ink)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {es
                    ? `Mejora "${sorted[0].title}" (${sorted[0].score}/100)`
                    : `Upgrade "${sorted[0].title}" (${sorted[0].score}/100)`}
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onReplace(sorted[0].id)}
                rightIcon={<ArrowRight size={14} />}
                style={{ borderColor: "#ffbf3d", color: "#ffdf6b", flexShrink: 0, padding: "0 12px" }}
              >
                {es ? "Cambiar" : "Swap"}
              </Button>
            </Card>
          ) : items.length >= 2 && agg.avg !== null && agg.avg >= 70 ? (
            <Card
              style={{
                padding: "12px 14px",
                background: "rgba(66,245,138,0.09)",
                border: "1px solid rgba(66,245,138,0.3)",
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}
            >
              <CheckCircle2 size={20} color="#42f58a" style={{ flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: "var(--ink)" }}>
                {es
                  ? "¡Carrito equilibrado! Sigue agregando productos o descubre recetas con lo que llevas."
                  : "Balanced basket! Keep adding items or explore recipes with what you have."}
              </div>
            </Card>
          ) : null}

          <div className="pls-eyebrow" style={{ padding: "2px 4px 0" }}>
            {es ? "Prioridad de reemplazo (menor a mayor puntaje)" : "Swap priority (lowest to highest score)"}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {sorted.map((it, idx) => {
              const band = bandOf(it.score);
              const color = band === "good" ? "var(--botanical)" : band === "warn" ? "var(--amber)" : "var(--crimson)";
              return (
                <motion.div
                  key={it.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(idx * 0.04, 0.25) }}
                >
                  <Card style={{ padding: 12 }}>
                    <div
                      role={onOpenItem ? "button" : undefined}
                      tabIndex={onOpenItem ? 0 : undefined}
                      onClick={() => onOpenItem?.(it)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onOpenItem?.(it); }}
                      style={{ display: "flex", alignItems: "center", gap: 12, cursor: onOpenItem ? "pointer" : "default" }}
                    >
                      <span style={{ width: 4, alignSelf: "stretch", borderRadius: 9999, background: color, flexShrink: 0 }} />
                      <ProductImage
                        src={it.imageUrl ?? it.thumb}
                        brandLogoUrl={it.brandLogoUrl}
                        alt={it.title}
                        fallbackLetter={(it.title || "?").slice(0, 1).toUpperCase()}
                        size={48}
                        radius={12}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {it.title}
                        </div>
                        <div style={{ fontSize: 11.5, color: "var(--ink-faint)" }}>
                          {it.grade}
                          {it.harmful > 0 ? ` · ${it.harmful} ${es ? "alerta(s)" : "flag(s)"}` : ""}
                        </div>
                      </div>
                      <span className="pls-display" style={{ fontSize: 20, fontWeight: 800, color, fontVariantNumeric: "tabular-nums" }}>
                        {it.score ?? "—"}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                      <Button variant="secondary" size="sm" onClick={() => onReplace(it.id)} leftIcon={<RefreshCw size={13} />} style={{ flex: 1 }}>
                        {es ? "Reemplazar" : "Replace"}
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => onRemove(it.id)} leftIcon={<Trash2 size={13} />}>
                        {es ? "Quitar" : "Remove"}
                      </Button>
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        </div>
      )}
    </main>
  );
}

export default CartView;
