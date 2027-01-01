"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { ChevronLeft, ChevronRight, ShoppingBasket } from "lucide-react";
import { Card } from "./UI";
import { loadTrips, type Trip } from "./Supermarket";

const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"];
const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function colorFor(avg: number | null): string {
  if (avg === null) return "#8ab9a8";
  if (avg >= 70) return "#42f58a";
  if (avg >= 40) return "#ffbf3d";
  return "#ff5e6b";
}

/**
 * Calendario interactivo de visitas al supermercado: los días con canasta se
 * marcan con un punto de color según el puntaje medio; al tocar un día se ve
 * el resumen y los productos de esa visita.
 */
export function TripsCalendar() {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());
  const [selected, setSelected] = useState<string | null>(null);
  const trips = useMemo(() => loadTrips(), []);
  const byDate = useMemo(() => {
    const map = new Map<string, Trip>();
    for (const t of trips) map.set(t.date, t);
    return map;
  }, [trips]);

  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  // Lunes como primer día de semana.
  const lead = (firstDay.getDay() + 6) % 7;
  const cells: (number | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const shift = (delta: number) => {
    const d = new Date(year, month + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
    setSelected(null);
  };

  const selectedTrip = selected ? byDate.get(selected) ?? null : null;

  return (
    <Card style={{ padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <button type="button" onClick={() => shift(-1)} aria-label="Mes anterior" style={navBtn}>
          <ChevronLeft size={16} strokeWidth={2.4} />
        </button>
        <div className="pls-display" style={{ fontSize: 15, fontWeight: 700, color: "#f8fffb" }}>
          {MONTHS[month]} {year}
        </div>
        <button type="button" onClick={() => shift(1)} aria-label="Mes siguiente" style={navBtn}>
          <ChevronRight size={16} strokeWidth={2.4} />
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 4, marginBottom: 4 }}>
        {WEEKDAYS.map((w, i) => (
          <div key={i} style={{ textAlign: "center", fontSize: 10, fontWeight: 700, color: "#8ab9a8" }}>{w}</div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 4 }}>
        {cells.map((d, i) => {
          if (d === null) return <div key={i} />;
          const key = iso(year, month, d);
          const trip = byDate.get(key);
          const isToday = key === iso(today.getFullYear(), today.getMonth(), today.getDate());
          const isSel = selected === key;
          return (
            <button
              key={i}
              type="button"
              onClick={() => trip && setSelected(isSel ? null : key)}
              aria-label={trip ? `${d}: ${trip.count} productos` : String(d)}
              style={{
                position: "relative",
                aspectRatio: "1 / 1",
                borderRadius: 10,
                border: isSel ? "1px solid #5eff94" : isToday ? "1px solid rgba(248,255,251,0.3)" : "1px solid transparent",
                background: trip ? "rgba(94,255,148,0.10)" : "rgba(255,255,255,0.03)",
                color: trip ? "#f8fffb" : "#7fa99a",
                fontSize: 12,
                fontWeight: 650,
                cursor: trip ? "pointer" : "default",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {d}
              {trip && (
                <span
                  style={{
                    position: "absolute",
                    bottom: 4,
                    left: "50%",
                    transform: "translateX(-50%)",
                    width: 6,
                    height: 6,
                    borderRadius: 9999,
                    background: colorFor(trip.avg),
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      {selectedTrip && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} style={{ marginTop: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <ShoppingBasket size={15} strokeWidth={2.2} style={{ color: "#5eff94" }} />
            <span style={{ fontSize: 13, fontWeight: 700, color: "#f8fffb" }}>
              {selectedTrip.date} · {selectedTrip.count} productos
            </span>
            <span className="pls-mono" style={{ marginLeft: "auto", fontSize: 14, fontWeight: 800, color: colorFor(selectedTrip.avg) }}>
              {selectedTrip.avg ?? "—"}
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {selectedTrip.items.map((it) => (
              <div key={it.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#c4e4d8" }}>{it.title}</span>
                <span className="pls-mono" style={{ fontWeight: 700, color: colorFor(it.score) }}>{it.score ?? "—"}</span>
              </div>
            ))}
          </div>
        </motion.div>
      )}

      {!selectedTrip && (
        <div style={{ marginTop: 12, fontSize: 11.5, color: "#8ab9a8", textAlign: "center" }}>
          Los días con punto son visitas al súper. Toca un día para ver su canasta.
        </div>
      )}
    </Card>
  );
}

const navBtn: React.CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: 9999,
  border: "1px solid rgba(248,255,251,0.14)",
  background: "rgba(255,255,255,0.04)",
  color: "#c4e4d8",
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

export default TripsCalendar;
