"use client";

import { useMemo } from "react";
import { motion } from "motion/react";
import { ShoppingBasket, Trash2 } from "lucide-react";
import { Sheet } from "./Sheet";
import { Button, Card, Chip } from "./UI";
import type { ScanResult } from "@/lib/contracts/schemas";
import { resultTitle } from "@/lib/client/nutritionView";

export interface BasketItem {
  id: string;
  recordId?: string;
  barcode?: string | null;
  title: string;
  score: number | null;
  grade: string;
  thumb: string | null;
  imageUrl?: string | null;
  brandLogoUrl?: string | null;
  ts: number;
  sugars: number | null;
  sodium: number | null;
  satfat: number | null;
  beneficial: number;
  harmful: number;
  ingredients: number;
}

export function basketItemFromResult(result: ScanResult, thumb: string | null, recordId?: string): BasketItem {
  const per = result.nutrition_analysis.per_100_units;
  const audit = result.ingredients_audit;
  return {
    id: `${result.product_identity.barcode ?? "p"}-${Date.now()}`,
    recordId,
    barcode: result.product_identity.barcode ?? null,
    title: resultTitle(result),
    score: result.deterministic_verdict.score_0_to_100,
    grade: result.deterministic_verdict.grade_label,
    thumb,
    imageUrl: result.product_identity.image_url ?? null,
    brandLogoUrl: result.product_identity.brand_logo_url ?? null,
    ts: Date.now(),
    sugars: per.total_sugars_g ?? null,
    sodium: per.sodium_mg ?? null,
    satfat: per.saturated_fat_g ?? null,
    beneficial: audit.filter((i) => i.rating === "beneficial").length,
    harmful: audit.filter((i) => i.rating === "harmful").length,
    ingredients: audit.length,
  };
}

const BASKET_KEY = "pls.basket";
const TRIPS_KEY = "pls.trips";

export interface Trip {
  date: string; // YYYY-MM-DD
  avg: number | null;
  count: number;
  items: BasketItem[];
}

export function loadTrips(): Trip[] {
  try {
    const raw = localStorage.getItem(TRIPS_KEY);
    return raw ? (JSON.parse(raw) as Trip[]) : [];
  } catch {
    return [];
  }
}

export function saveTrips(trips: Trip[]) {
  try {
    localStorage.setItem(TRIPS_KEY, JSON.stringify(trips.slice(-120)));
  } catch {
    /* almacenamiento no disponible */
  }
}

/** Guarda/actualiza el viaje de supermercado de HOY con la canasta actual. */
export function recordTripToday(items: BasketItem[]) {
  if (items.length === 0) return;
  const date = new Date().toISOString().slice(0, 10);
  const scores = items.map((i) => i.score).filter((s): s is number => s !== null);
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  const trips = loadTrips();
  const trip: Trip = { date, avg, count: items.length, items };
  const idx = trips.findIndex((t) => t.date === date);
  if (idx >= 0) trips[idx] = trip;
  else trips.push(trip);
  saveTrips(trips);
}

export function loadBasket(): BasketItem[] {
  try {
    const raw = localStorage.getItem(BASKET_KEY);
    return raw ? (JSON.parse(raw) as BasketItem[]) : [];
  } catch {
    return [];
  }
}

export function saveBasket(items: BasketItem[]) {
  try {
    localStorage.setItem(BASKET_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {
    /* almacenamiento no disponible */
  }
}

function bandOf(score: number | null): "good" | "warn" | "bad" {
  if (score === null) return "warn";
  if (score >= 70) return "good";
  if (score >= 40) return "warn";
  return "bad";
}

/**
 * Canasta del modo supermercado: análisis agregado de todo lo escaneado.
 * Se guarda solo en el dispositivo.
 */
export function BasketSheet({
  open,
  onClose,
  items,
  onClear,
  onReplace,
  onRemove,
}: {
  open: boolean;
  onClose: () => void;
  items: BasketItem[];
  onClear: () => void;
  onReplace?: (id: string) => void;
  onRemove?: (id: string) => void;
}) {
  // De peor a mejor: lo que hay que "trabajar" primero arriba.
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
    const low = items.filter((i) => i.score !== null && i.score < 40).length;
    return { avg, good, warn, bad, highSugar, highSodium, harmful, low };
  }, [items]);

  if (items.length === 0) {
    return (
      <Sheet open={open} onClose={onClose} title="Canasta del súper">
        <div style={{ padding: "24px 8px", textAlign: "center", color: "#8ab9a8", fontSize: 14 }}>
          Aún no has agregado productos. Escanea en modo supermercado y aparecerán aquí.
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet open={open} onClose={onClose} title="Canasta del súper" eyebrow={`${items.length} productos`}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {/* Resumen agregado */}
        <Card style={{ padding: 16 }}>
          <div className="pls-eyebrow" style={{ marginBottom: 12 }}>Resumen de la canasta</div>
          <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
            <div style={{ flex: 1, textAlign: "center", padding: "12px 8px", borderRadius: 16, background: "rgba(94,255,148,0.1)", border: "1px solid rgba(94,255,148,0.25)" }}>
              <div className="pls-display" style={{ fontSize: 26, fontWeight: 800, color: "#5eff94" }}>{agg.avg ?? "—"}</div>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: "#8ab9a8" }}>PUNTAJE MEDIO</div>
            </div>
            <div style={{ flex: 1, textAlign: "center", padding: "12px 8px", borderRadius: 16, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(248,255,251,0.08)" }}>
              <div className="pls-display" style={{ fontSize: 26, fontWeight: 800, color: "#f8fffb" }}>{items.length}</div>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: "#8ab9a8" }}>PRODUCTOS</div>
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <Chip variant="success" size="sm">{agg.good} buenos</Chip>
            <Chip variant="warning" size="sm">{agg.warn} moderados</Chip>
            <Chip variant="danger" size="sm">{agg.bad} a revisar</Chip>
            {agg.highSugar > 0 && <Chip variant="warning" size="sm">{agg.highSugar} altos en azúcar</Chip>}
            {agg.highSodium > 0 && <Chip variant="warning" size="sm">{agg.highSodium} altos en sodio</Chip>}
            {agg.harmful > 0 && <Chip variant="danger" size="sm">{agg.harmful} ingredientes en alerta</Chip>}
          </div>

          {agg.low > 0 && (
            <div style={{ marginTop: 12, fontSize: 12.5, lineHeight: 1.6, color: "#ffbf3d" }}>
              Tienes {agg.low} {agg.low === 1 ? "producto" : "productos"} por debajo de 40. Cámbialos por mejores opciones para subir el puntaje de tu canasta.
            </div>
          )}
        </Card>

        <div className="pls-eyebrow" style={{ margin: "0 0 8px" }}>De menor a mayor calificación</div>

        {/* Lista */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {sorted.map((it) => {
            const band = bandOf(it.score);
            const color = band === "good" ? "#42f58a" : band === "warn" ? "#ffbf3d" : "#ff5e6b";
            return (
              <div key={it.id} style={{ padding: "10px 12px", borderRadius: 16, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(248,255,251,0.08)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ width: 4, alignSelf: "stretch", borderRadius: 9999, background: color }} />
                  {it.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={it.thumb} alt="" style={{ width: 40, height: 40, borderRadius: 10, objectFit: "cover", flexShrink: 0 }} />
                  ) : (
                    <span style={{ width: 40, height: 40, borderRadius: 10, background: "rgba(255,255,255,0.06)", flexShrink: 0 }} />
                  )}
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 13.5, fontWeight: 650, color: "#f8fffb", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.title}</span>
                    <span style={{ display: "block", fontSize: 11.5, color: "#8ab9a8" }}>{it.grade}</span>
                  </span>
                  <span className="pls-mono" style={{ fontSize: 15, fontWeight: 800, color }}>{it.score ?? "—"}</span>
                </div>
                {(onReplace || onRemove) && (
                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    {onReplace && (
                      <Button variant="secondary" size="sm" onClick={() => onReplace(it.id)} style={{ flex: 1, justifyContent: "center", fontSize: 12 }}>
                        Reemplazar
                      </Button>
                    )}
                    {onRemove && (
                      <Button variant="danger" size="sm" onClick={() => onRemove(it.id)} style={{ justifyContent: "center", fontSize: 12 }} leftIcon={<Trash2 size={13} strokeWidth={2.2} />}>
                        Quitar
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <Button variant="danger" size="sm" onClick={onClear} leftIcon={<Trash2 size={15} strokeWidth={2} />}>
          Vaciar canasta
        </Button>

        <div style={{ fontSize: 11.5, color: "#8ab9a8", textAlign: "center" }}>
          <ShoppingBasket size={13} strokeWidth={2} style={{ verticalAlign: -2 }} /> Canasta guardada solo en este dispositivo.
        </div>
      </div>
    </Sheet>
  );
}

export default BasketSheet;
