"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Search, Trash2, ScanLine, CalendarDays, List } from "lucide-react";
import { Button, Card, Chip } from "./UI";
import { TripsCalendar } from "./TripsCalendar";
import { ProductImage } from "./ProductImage";
import type { HistoryRecord } from "@/lib/client/history";
import { fmtTimestamp, gradeTone, resultTitle } from "@/lib/client/nutritionView";
import { usePrefs } from "@/components/providers";

interface HistoryViewProps {
  records: HistoryRecord[];
  onOpenRecord: (rec: HistoryRecord) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
  onScan: () => void;
}

type FilterKey = "all" | "good" | "mid" | "bad";
type ModeKey = "list" | "calendar";

export function HistoryView({ records, onOpenRecord, onDelete, onClear, onScan }: HistoryViewProps) {
  const { lang } = usePrefs();
  const es = lang === "es";
  const [mode, setMode] = useState<ModeKey>("list");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((rec) => {
      const r = rec.result[lang];
      const title = resultTitle(r).toLowerCase();
      const brand = (r.product_identity.brand ?? "").toLowerCase();
      if (q && !title.includes(q) && !brand.includes(q)) return false;
      const s = r.deterministic_verdict.score_0_to_100;
      if (filter === "good") return s !== null && s >= 70;
      if (filter === "mid") return s !== null && s >= 50 && s < 70;
      if (filter === "bad") return s !== null && s < 50;
      return true;
    });
  }, [records, lang, query, filter]);

  const trendData = useMemo(() => {
    return [...records]
      .reverse()
      .filter((r) => r.result.es.deterministic_verdict.score_0_to_100 !== null)
      .slice(-14)
      .map((r, i) => ({
        idx: i + 1,
        score: r.result.es.deterministic_verdict.score_0_to_100 as number,
        name: resultTitle(r.result[lang]).slice(0, 18),
      }));
  }, [records, lang]);

  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "18px 16px 120px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 14 }}>
        <div>
          <h1 className="pls-display" style={{ fontSize: 26, fontWeight: 780, color: "var(--ink)", margin: 0 }}>
            {es ? "Historial" : "History"}
          </h1>
          <p style={{ fontSize: 13, color: "var(--ink-faint)", margin: "2px 0 0" }}>
            {es ? `${records.length} escaneo(s) guardados localmente` : `${records.length} scan(s) saved locally`}
          </p>
        </div>

        <div
          style={{
            display: "flex",
            padding: 3,
            borderRadius: 12,
            border: "1px solid var(--stroke)",
            background: "var(--glass)",
            gap: 2,
          }}
        >
          <button
            type="button"
            onClick={() => setMode("list")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "6px 10px",
              borderRadius: 9,
              border: "none",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
              background: mode === "list" ? "var(--accent)" : "transparent",
              color: mode === "list" ? "#05230f" : "var(--ink-muted)",
            }}
          >
            <List size={14} /> {es ? "Lista" : "List"}
          </button>
          <button
            type="button"
            onClick={() => setMode("calendar")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "6px 10px",
              borderRadius: 9,
              border: "none",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
              background: mode === "calendar" ? "var(--accent)" : "transparent",
              color: mode === "calendar" ? "#05230f" : "var(--ink-muted)",
            }}
          >
            <CalendarDays size={14} /> {es ? "Calendario" : "Calendar"}
          </button>
        </div>
      </div>

      {mode === "calendar" ? (
        <TripsCalendar />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {/* Score Trend Sparkline */}
          {trendData.length >= 2 && (
            <Card style={{ padding: 14 }}>
              <div className="pls-eyebrow" style={{ marginBottom: 8 }}>
                {es ? "Tendencia de puntajes recientes" : "Recent score trend"}
              </div>
              <div style={{ width: "100%", height: 110 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
                    <defs>
                      <linearGradient id="pls-trend-fill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#42f58a" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#42f58a" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="idx" hide />
                    <YAxis domain={[0, 100]} tick={{ fill: "#8ab9a8", fontSize: 10 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        background: "var(--bg-elev)",
                        border: "1px solid var(--stroke-strong)",
                        borderRadius: 10,
                        fontSize: 12,
                        color: "var(--ink)",
                      }}
                    />
                    <Area type="monotone" dataKey="score" stroke="#42f58a" strokeWidth={2.2} fill="url(#pls-trend-fill)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}

          {/* Search & filter pills */}
          {records.length > 0 && (
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "0 12px",
                  height: 44,
                  borderRadius: 14,
                  border: "1px solid var(--stroke)",
                  background: "var(--glass)",
                }}
              >
                <Search size={16} style={{ color: "var(--ink-faint)", flexShrink: 0 }} />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={es ? "Buscar por producto o marca…" : "Search product or brand…"}
                  style={{
                    flex: 1,
                    background: "transparent",
                    border: "none",
                    outline: "none",
                    color: "var(--ink)",
                    fontSize: 14,
                  }}
                />
              </div>

              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(
                  [
                    ["all", es ? "Todos" : "All"],
                    ["good", es ? "Buenos (70+)" : "Good (70+)"],
                    ["mid", es ? "Regular (50–69)" : "Fair (50–69)"],
                    ["bad", es ? "Bajos (<50)" : "Low (<50)"],
                  ] as [FilterKey, string][]
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFilter(k)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 9999,
                      border: filter === k ? "1px solid var(--accent)" : "1px solid var(--stroke)",
                      background: filter === k ? "var(--accent-soft)" : "var(--glass)",
                      color: filter === k ? "var(--accent)" : "var(--ink-muted)",
                      fontSize: 12,
                      fontWeight: 650,
                      cursor: "pointer",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}

          {records.length === 0 ? (
            <Card style={{ padding: "36px 20px", textAlign: "center" }}>
              <ScanLine size={28} style={{ color: "var(--accent)", margin: "0 auto 12px" }} />
              <div style={{ fontSize: 17, fontWeight: 720, color: "var(--ink)", marginBottom: 6 }}>
                {es ? "Sin escaneos todavía" : "No scans yet"}
              </div>
              <p style={{ fontSize: 13, color: "var(--ink-faint)", margin: "0 auto 18px", maxWidth: 280 }}>
                {es ? "Tus análisis aparecerán aquí guardados en tu dispositivo." : "Your analyses will show up here saved on your device."}
              </p>
              <Button variant="primary" size="md" onClick={onScan} leftIcon={<ScanLine size={17} />}>
                {es ? "Escanear ahora" : "Scan now"}
              </Button>
            </Card>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {filtered.map((rec, i) => {
                const res = rec.result[lang];
                const v = res.deterministic_verdict;
                const tone = gradeTone(v.grade_label);
                const badgeColor =
                  tone === "botanical" ? "var(--botanical)" : tone === "amber" ? "var(--amber)" : tone === "coral" || tone === "crimson" ? "var(--crimson)" : "var(--ink-faint)";
                return (
                  <motion.div
                    key={rec.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.03, 0.2) }}
                  >
                    <Card style={{ padding: 10 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <button
                          type="button"
                          onClick={() => onOpenRecord(rec)}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            display: "flex",
                            alignItems: "center",
                            gap: 12,
                            background: "transparent",
                            border: "none",
                            padding: 0,
                            textAlign: "left",
                            cursor: "pointer",
                          }}
                        >
                          <ProductImage
                            src={res.product_identity.image_url ?? rec.thumb}
                            brandLogoUrl={res.product_identity.brand_logo_url}
                            alt={resultTitle(res)}
                            fallbackLetter={(res.product_identity.brand || resultTitle(res) || "?").slice(0, 1).toUpperCase()}
                            size={54}
                            radius={14}
                          />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {resultTitle(res)}
                            </div>
                            <div style={{ fontSize: 11.5, color: "var(--ink-faint)", marginTop: 2, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span>{v.grade_label}</span>
                              <span>·</span>
                              <span>{fmtTimestamp(rec.savedAt, lang)}</span>
                              {rec.meta.demo && <Chip variant="info" size="sm">Demo</Chip>}
                            </div>
                          </div>
                          <span className="pls-display" style={{ fontSize: 19, fontWeight: 800, color: badgeColor, fontVariantNumeric: "tabular-nums" }}>
                            {v.score_0_to_100 ?? "—"}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label={es ? "Eliminar" : "Delete"}
                          onClick={() => onDelete(rec.id)}
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 10,
                            border: "1px solid var(--stroke)",
                            background: "transparent",
                            color: "var(--ink-faint)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                            flexShrink: 0,
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </Card>
                  </motion.div>
                );
              })}

              {confirmClear ? (
                <Card style={{ padding: 12, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <span style={{ fontSize: 13, color: "var(--ink)", fontWeight: 600 }}>
                    {es ? "¿Borrar todo el historial?" : "Clear all history?"}
                  </span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <Button variant="secondary" size="sm" onClick={() => setConfirmClear(false)}>
                      {es ? "No" : "Cancel"}
                    </Button>
                    <Button variant="danger" size="sm" onClick={() => { onClear(); setConfirmClear(false); }}>
                      {es ? "Borrar" : "Clear"}
                    </Button>
                  </div>
                </Card>
              ) : (
                <Button variant="ghost" size="sm" onClick={() => setConfirmClear(true)} leftIcon={<Trash2 size={14} />}>
                  {es ? "Vaciar historial" : "Clear history"}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </main>
  );
}

export default HistoryView;
