"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { motion } from "motion/react";
import { ArrowLeft, Camera, ImagePlus, ChevronRight, Info, Sparkles, Check, AlertTriangle, ShieldCheck, ScanText } from "lucide-react";
import { Button, Card, Chip, Modal, Tabs } from "./UI";
import { ProductImageAnimated } from "./ProductImage";
import { LabelXRayTab } from "./LabelXRayTab";
import { decodeLabel } from "@/lib/engine/labelDecoder";
import {
  ScoreDial,
  NutrientBars,
  ScoreBreakdownChart,
  RadarSpark,
  type NutrientBarTone,
  type SentimentPoint,
} from "@/components/viz/NutritionViz";
import { PieChart3D } from "@/components/viz/PieChart3D";
import type { ScanResult, IntelItem } from "@/lib/contracts/schemas";
import type { RequestPhotoEvent, ResultEnvelope } from "@/lib/contracts/stream";
import type { SheetState } from "@/components/resultTypes";
import { resultTitle } from "@/lib/client/nutritionView";
import { gradeTone } from "@/lib/client/nutritionView";
import { usePrefs } from "./providers";

interface ResultViewProps {
  envelope: ResultEnvelope;
  needPhoto: RequestPhotoEvent | null;
  photoCount: number;
  addingPhoto: boolean;
  onOpenSheet: (sheet: SheetState) => void;
  onNewScan: () => void;
  onTakePhoto: (angle: RequestPhotoEvent["angle"] | null) => void;
  onAddFiles: (files: File[]) => void;
  onRetryRadar?: () => void;
  inCart?: boolean;
  cartCount?: number;
  fromCart?: boolean;
  cartScanActive?: boolean;
  onAddToCart?: () => void;
  onOpenBasket?: () => void;
  onExploreLabel?: (category: string) => void;
}

type TabId = "overview" | "nutrition" | "ingredients" | "label" | "radar";

const EXPLAIN_TEXTS = {
  score: "Es una guía 0-100 basada en lo que se leyó de la etiqueta: nutrientes, ingredientes y señales de calidad. No es diagnóstico médico.",
  nutrition: "Valores por 100g para comparar fácil. Verde = bajo, ámbar = medio, rojo = alto. Basado en guías OMS/FDA.",
  ingredients: "Ordenados por cantidad (mayor a menor). Verde = bueno, ámbar = moderado, rojo = evitar, gris = neutro.",
  radar: "Alertas de seguridad, restricciones por país y estudios recientes. Toca para ver detalles y fuente.",
};

export function ResultView({ envelope, needPhoto, photoCount, addingPhoto, onOpenSheet, onNewScan, onTakePhoto, onAddFiles, onRetryRadar, inCart, cartCount = 0, fromCart = false, cartScanActive = false, onAddToCart, onOpenBasket, onExploreLabel }: ResultViewProps) {
  const { lang } = usePrefs();
  const [tab, setTab] = useState<TabId>("overview");
  const [explainOpen, setExplainOpen] = useState<string | null>(null);
  const [scoreStuck, setScoreStuck] = useState(false);
  const addInputRef = useRef<HTMLInputElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLElement>(null);

  // Reinicia siempre a "Resumen" cuando se carga otro producto
  useEffect(() => {
    setTab("overview");
  }, [envelope]);

  const jumpToTab = (next: TabId) => {
    setTab(next);
    tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    const el = heroRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(([entry]) => setScoreStuck(!entry.isIntersecting), {
      threshold: 0,
      rootMargin: "-80px 0px 0px 0px",
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [envelope]);
  const result = envelope.result[lang];
  const meta = envelope.meta;
  const id = result.product_identity;
  const v = result.deterministic_verdict;
  const tone = gradeTone(v.grade_label);
  const score = v.score_0_to_100 ?? null;
  const isProvisional = v.is_provisional;

  const tabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: "overview", label: "Resumen", icon: <ShieldCheck size={16} strokeWidth={2} /> },
    { id: "nutrition", label: "Nutrición", icon: <Sparkles size={16} strokeWidth={2} /> },
    { id: "ingredients", label: "Ingredientes", icon: <Sparkles size={16} strokeWidth={2} /> },
    { id: "label", label: "Etiqueta", icon: <ScanText size={16} strokeWidth={2} /> },
    { id: "radar", label: "Alertas", icon: <AlertTriangle size={16} strokeWidth={2} /> },
  ];

  const toneColors = {
    botanical: { bg: "rgba(66,245,138,0.16)", border: "#42f58a", text: "#42f58a", label: "Excelente" },
    amber: { bg: "rgba(255,191,61,0.16)", border: "#ffbf3d", text: "#ffbf3d", label: "Regular" },
    coral: { bg: "rgba(255,139,77,0.16)", border: "#ff8b4d", text: "#ff8b4d", label: "Malo" },
    cyan: { bg: "rgba(61,214,255,0.16)", border: "#3dd6ff", text: "#3dd6ff", label: "Regular" },
    crimson: { bg: "rgba(255,94,107,0.16)", border: "#ff5e6b", text: "#ff5e6b", label: "Evitar" },
    neutral: { bg: "rgba(159,216,194,0.12)", border: "rgba(159,216,194,0.45)", text: "#9fd8c2", label: "Datos insuficientes" },
  } as const;

  const currentTone = toneColors[tone as keyof typeof toneColors] || toneColors.botanical;

  return (
    <motion.main
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      style={{ minHeight: "100dvh", background: "var(--bg)", paddingBottom: 100 }}
    >
      <input
        ref={addInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        multiple
        style={{ display: "none" }}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/"));
          e.target.value = "";
          if (files.length > 0) onAddFiles(files);
        }}
        aria-hidden="true"
        tabIndex={-1}
      />

      {/* Barra de puntaje fija: el veredicto siempre a la vista al hacer scroll */}
      <motion.div
        initial={false}
        animate={{ y: scoreStuck ? 0 : -90, opacity: scoreStuck ? 1 : 0 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        style={{
          position: "fixed",
          top: 70,
          left: 0,
          right: 0,
          zIndex: 45,
          pointerEvents: scoreStuck ? "auto" : "none",
          display: "flex",
          justifyContent: "center",
          padding: "8px 16px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            maxWidth: 720,
            width: "100%",
            padding: "8px 14px",
            borderRadius: 9999,
            background: "rgba(10,31,26,0.92)",
            border: `1px solid ${currentTone.border}`,
            boxShadow: "0 12px 32px -14px rgba(0,0,0,0.7)",
          }}
        >
          <span
            style={{
              width: 40,
              height: 40,
              flexShrink: 0,
              borderRadius: 9999,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: currentTone.bg,
              border: `2px solid ${currentTone.border}`,
              color: currentTone.text,
              fontSize: 15,
              fontWeight: 800,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {score !== null ? score : "—"}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#f8fffb", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {resultTitle(result)}
            </div>
            <div style={{ fontSize: 11, fontWeight: 600, color: currentTone.text }}>{v.grade_label}</div>
          </div>
          <Button variant="ghost" size="sm" onClick={() => onOpenSheet({ kind: "breakdown" })} style={{ color: "#9fd8c2", fontSize: 12, fontWeight: 650 }}>
            Detalle
          </Button>
        </div>
      </motion.div>

      <main style={{ maxWidth: 720, margin: "0px auto", padding: "12px 16px 120px", overflowX: "clip", width: "100%" }}>

        {/* Navegación clara de regreso (conserva contexto de Carrito!) */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <Button
            variant="ghost"
            size="sm"
            onClick={(fromCart || cartScanActive) && onOpenBasket ? onOpenBasket : onNewScan}
            leftIcon={<ArrowLeft size={16} strokeWidth={2.2} />}
            style={{ padding: "0 8px", color: "var(--ink-muted)" }}
          >
            {(fromCart || cartScanActive) && onOpenBasket ? "Carrito" : "Inicio"}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onTakePhoto(null)} leftIcon={<Camera size={15} strokeWidth={2.2} />} style={{ padding: "0 10px", color: "var(--accent)", fontSize: 12.5, fontWeight: 700 }}>
            Escanear otro
          </Button>
        </div>

        {/* Product Header Card */}
        <motion.section ref={heroRef} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
          <Card elevated style={{ padding: 20 }}>
            <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
              <ProductImageAnimated
                src={id.image_url}
                brandLogoUrl={id.brand_logo_url}
                alt={id.brand || resultTitle(result)}
                fallbackLetter={(id.brand || resultTitle(result) || "?").slice(0, 1).toUpperCase()}
                size={112}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                  {meta.demo && <Chip variant="info" size="sm">Demo</Chip>}
                  {isProvisional && <Chip variant="warning" size="sm">Datos incompletos</Chip>}
                </div>
                <h1 className="pls-display" style={{ fontSize: "clamp(22px,5.4vw,30px)", fontWeight: 750, color: "var(--ink)", marginBottom: 8 }}>
                  {resultTitle(result)}
                </h1>
                {id.brand && (
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: "#9fd8c2", marginBottom: 6 }}>{id.brand}</div>
                )}
                {id.category && (
                  <div style={{ fontSize: 12.5, color: "#8ab9a8", marginBottom: 6 }}>{id.category}</div>
                )}
                {!id.brand && !id.category && (
                  <div style={{ fontSize: 12.5, lineHeight: 1.6, color: "#8ab9a8" }}>
                    No logramos identificar el producto, pero analizamos todo lo que se lee en la etiqueta.
                  </div>
                )}
                {/* Barra guiada de continuidad con el carrito */}
                <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                  {inCart ? (
                    <>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <Chip variant="success" size="sm">✓ En tu carrito{cartCount > 0 ? ` (${cartCount})` : ""}</Chip>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                        <Button variant="secondary" size="sm" fullWidth onClick={() => onTakePhoto(null)} style={{ fontSize: 12, padding: "0 10px" }}>
                          Escanear otro
                        </Button>
                        {onOpenBasket && (
                          <Button variant="primary" size="sm" fullWidth onClick={onOpenBasket} style={{ fontSize: 12, padding: "0 10px" }}>
                            Ir al carrito
                          </Button>
                        )}
                      </div>
                    </>
                  ) : (
                    onAddToCart && (
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <Button variant={cartScanActive ? "primary" : "secondary"} size="sm" onClick={onAddToCart} style={{ fontSize: 12.5, fontWeight: 750 }}>
                          + Añadir al carrito
                        </Button>
                        {cartScanActive && onOpenBasket && (
                          <Button variant="ghost" size="sm" onClick={onOpenBasket} style={{ fontSize: 12, color: "#9fd8c2", padding: "0 6px" }}>
                            Volver al carrito
                          </Button>
                        )}
                      </div>
                    )
                  )}
                </div>
                {meta.dataSources && (
                  <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 5 }}>
                    {meta.dataSources.off && <Chip variant="info" size="sm">OFF</Chip>}
                    {meta.dataSources.upcitemdb && <Chip variant="info" size="sm">UPCitemdb</Chip>}
                    {meta.dataSources.usda && <Chip variant="info" size="sm">USDA</Chip>}
                    {meta.dataSources.brandLogo !== "none" && <Chip variant="success" size="sm">Logo</Chip>}
                    {meta.dataSources.openfda && <Chip variant="warning" size="sm">openFDA</Chip>}
                  </div>
                )}
              </div>
            </div>

            {/* Score hero */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.16, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              style={{
                marginTop: 18,
                padding: "18px 20px",
                borderRadius: 18,
                background: `linear-gradient(135deg, ${currentTone.bg}, rgba(255,255,255,0.02))`,
                border: `1px solid ${currentTone.border}`,
                boxShadow: "inset 0 1px 0 rgba(255,255,255,0.06)",
                display: "flex",
                alignItems: "center",
                gap: 16,
              }}
            >
              <div style={{ flexShrink: 0, width: 120, position: "relative" }}>
                <div
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    inset: -16,
                    borderRadius: 9999,
                    background: `radial-gradient(circle, ${currentTone.bg}, transparent 68%)`,
                    zIndex: 0,
                  }}
                />
                <div style={{ position: "relative", zIndex: 1 }}>
                  <ScoreDial score={score} tone={tone} label="Salud global" size={120} />
                </div>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.09em", textTransform: "uppercase", color: currentTone.text, marginBottom: 4 }}>
                  Puntaje global
                </div>
                <div style={{ fontSize: 17, fontWeight: 700, color: "var(--ink)", marginBottom: 8 }}>{v.grade_label}</div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onOpenSheet({ kind: "breakdown" })}
                  rightIcon={<ChevronRight size={15} strokeWidth={2.5} />}
                  style={{ padding: "0px", color: "#9fd8c2", fontSize: 12.5, fontWeight: 650 }}
                >
                  Ver cómo se calcula
                </Button>
              </div>
            </motion.div>
          </Card>
        </motion.section>

        {/* Quick Action Tiles */}
        <motion.section initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} style={{ marginTop: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
            {[
              {
                id: "overview" as const,
                label: "Puntaje",
                value: score !== null ? String(score) : "—",
                suffix: score !== null ? "/100" : "",
                color: "#5eff94",
                bg: "rgba(94,255,148,0.1)",
                border: "rgba(94,255,148,0.28)",
              },
              {
                id: "nutrition" as const,
                label: "Nutrientes",
                value: String(
                  Object.values(result.nutrition_analysis.per_100_units).filter((n) => n !== null).length
                ),
                suffix: "leídos",
                color: "#3dd6ff",
                bg: "rgba(61,214,255,0.1)",
                border: "rgba(61,214,255,0.26)",
              },
              {
                id: "radar" as const,
                label: "Alertas",
                value: String(
                  result.global_intelligence.active_recalls.length +
                    result.global_intelligence.banned_or_restricted_countries.length
                ),
                suffix: "hallazgos",
                color: "#ff5e6b",
                bg: "rgba(255,94,107,0.1)",
                border: "rgba(255,94,107,0.26)",
              },
            ].map((tile) => (
              <Button
                key={tile.id}
                variant="ghost"
                onClick={() => jumpToTab(tile.id)}
                style={{
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 2,
                  padding: "12px 12px",
                  borderRadius: 20,
                  textAlign: "left",
                  background: tile.bg,
                  border: `1px solid ${tile.border}`,
                  color: "#f8fffb",
                  minHeight: 78,
                }}
              >
                <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: tile.color }}>
                  {tile.label}
                </span>
                <span style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                  <span style={{ fontSize: 24, fontWeight: 800, color: "#f8fffb", fontVariantNumeric: "tabular-nums", lineHeight: 1.1 }}>
                    {tile.value}
                  </span>
                  {tile.suffix ? (
                    <span style={{ fontSize: 10.5, fontWeight: 600, color: "#8ab9a8" }}>{tile.suffix}</span>
                  ) : null}
                </span>
              </Button>
            ))}
          </div>
        </motion.section>

        {/* Tabs */}
          <motion.section ref={tabsRef} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} style={{ marginTop: 20, scrollMarginTop: 76 }}>
            <Tabs
              tabs={tabs.map(t => ({ id: t.id, label: t.label, icon: t.icon }))}
              activeTab={tab}
              onChange={(id) => setTab(id as TabId)}
            />
          </motion.section>

          {/* Tab Content */}
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            style={{ marginTop: 16, overflowX: "clip", maxWidth: "100%" }}
          >
            {tab === "overview" && <OverviewTab result={result} v={v} score={score} onExplain={setExplainOpen} onOpenLabelTab={() => jumpToTab("label")} />}
            {tab === "nutrition" && <NutritionTab result={result} onExplain={setExplainOpen} />}
            {tab === "ingredients" && <IngredientsTab result={result} onOpenSheet={onOpenSheet} onExplain={setExplainOpen} />}
            {tab === "label" && <LabelXRayTab result={result} onOpenSheet={onOpenSheet} onTakePhoto={onTakePhoto} onExploreLabel={onExploreLabel} />}
            {tab === "radar" && <RadarTab result={result} meta={meta} onOpenSheet={onOpenSheet} onExplain={setExplainOpen} />}
          </motion.div>

          {/* Need Photo Banner (in-flow: nunca tapa KPIs ni el veredicto) */}
          {needPhoto && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              style={{
                marginTop: 18,
                padding: "16px 20px",
                borderRadius: 20,
                background: "#184439",
                border: "1px solid #ffbf3d",
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                <AlertTriangle size={20} strokeWidth={2} style={{ color: "#ffbf3d", flexShrink: 0, marginTop: 2 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "#ffbf3d", marginBottom: 4 }}>Falta información</div>
                  <div style={{ fontSize: 13, lineHeight: 1.6, color: "#c4e4d8" }}>
                    {needPhoto.reason || "Necesitamos una foto más clara para leer la etiqueta completa."}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <Button variant="secondary" size="sm" fullWidth onClick={() => addInputRef.current?.click()}>
                  <ImagePlus size={16} strokeWidth={2} /> Subir foto
                </Button>
                <Button variant="primary" size="sm" fullWidth onClick={() => onTakePhoto(needPhoto.angle)} disabled={addingPhoto} leftIcon={<Camera size={16} strokeWidth={2} />}>
                  {addingPhoto ? "Procesando..." : "Tomar foto"}
                </Button>
              </div>
            </motion.div>
          )}

        </main>

        {/* Explain Modals */}
        {explainOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{ position: "fixed", inset: 0, zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "rgba(5,25,20,0.6)" }}
            onClick={() => setExplainOpen(null)}
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                maxWidth: 480, width: "100%", background: "#13332b", border: "1px solid rgba(248,255,251,0.14)",
                borderRadius: 20, boxShadow: "0 24px 64px rgba(0,0,0,0.32)", overflow: "hidden",
              }}
            >
              <div style={{ padding: "16px 20px", borderBottom: "1px solid rgba(248,255,251,0.12)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <h2 style={{ fontSize: 18, fontWeight: 650, color: "#f8fffb" }}>{explainOpen === "score" ? "¿Qué significa el puntaje?" : explainOpen === "nutrition" ? "Cómo leer la nutrición" : explainOpen === "ingredients" ? "Cómo leer ingredientes" : "Alertas y radar"}</h2>
                <button onClick={() => setExplainOpen(null)} style={{ width: 36, height: 36, borderRadius: 9999, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(248,255,251,0.12)", color: "#c4e4d8", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }} aria-label="Cerrar">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
                </button>
              </div>
              <div style={{ padding: 20, color: "#c4e4d8", lineHeight: 1.7, fontSize: 14 }}>
                {EXPLAIN_TEXTS[explainOpen as keyof typeof EXPLAIN_TEXTS] || "Información no disponible."}
              </div>
            </motion.div>
          </motion.div>
        )}

      {/* Bottom spacer for fixed elements */}
      <div style={{ height: 120 }}></div>
    </motion.main>
  );
}

// Sub-components
interface ExplainFn {
  (key: string): void;
}

function OverviewTab({
  result,
  v,
  score,
  onExplain,
  onOpenLabelTab,
}: {
  result: ScanResult;
  v: ScanResult["deterministic_verdict"];
  score: number | null;
  onExplain: ExplainFn;
  onOpenLabelTab: () => void;
}) {
  const { lang } = usePrefs();
  const [open, setOpen] = useState(false);
  const labelItems = decodeLabel(result, lang);
  const top3: { text: string; kind: "good" | "neutral" | "bad" }[] = [];
  if (v.pros[0]) top3.push({ text: v.pros[0], kind: "good" });
  const caution = result.ingredients_audit.find((i) => i.rating === "caution");
  if (caution) top3.push({ text: `Con precaución: ${caution.raw_name}`, kind: "neutral" });
  if (v.cons[0]) top3.push({ text: v.cons[0], kind: "bad" });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Headline corta (sin columnas de texto) */}
      <Card style={{ padding: "14px 18px", background: "linear-gradient(135deg, rgba(94,255,148,0.1), rgba(61,214,255,0.06))", border: "1px solid rgba(94,255,148,0.18)" }}>
        <h2 style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.35, color: "#f8fffb", margin: 0 }}>
          {v.headline}
        </h2>
      </Card>

      {/* Top 3 razones: decisión en 5 segundos */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {top3.slice(0, 3).map((r, i) => (
          <div
            key={i}
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
              padding: "10px 14px",
              borderRadius: 14,
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(248,255,251,0.07)",
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 9999,
                marginTop: 6,
                flexShrink: 0,
                background: r.kind === "good" ? "#42f58a" : r.kind === "bad" ? "#ff5e6b" : "#ffbf3d",
              }}
            />
            <span style={{ fontSize: 13.5, lineHeight: 1.5, color: "#e6f5ee" }}>{r.text}</span>
          </div>
        ))}
      </div>

      <Button variant="secondary" size="sm" onClick={() => setOpen((x) => !x)} style={{ justifyContent: "center" }}>
        {open ? "Ocultar análisis" : "Ver análisis completo"}
      </Button>

      {/* Vista previa de Radiografía de Etiqueta (sellos, promos, época, códigos) */}
      {labelItems.length > 0 && (
        <Card interactive onClick={onOpenLabelTab} style={{ padding: 14 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <ScanText size={16} style={{ color: "#5eff94" }} />
              <span style={{ fontSize: 12.5, fontWeight: 720, color: "#f8fffb" }}>
                {lang === "es"
                  ? `Qué trae la etiqueta (${labelItems.length})`
                  : `What's on the label (${labelItems.length})`}
              </span>
            </div>
            <ChevronRight size={15} style={{ color: "#5eff94" }} />
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {labelItems.slice(0, 4).map((it) => (
              <Chip
                key={it.id}
                variant={
                  it.category === "certification"
                    ? "success"
                    : it.category === "promotion" || it.category === "seasonal"
                      ? "warning"
                      : it.category === "warning"
                        ? "danger"
                        : "info"
                }
                size="sm"
              >
                {it.categoryLabel}: {it.title.length > 22 ? it.title.slice(0, 22) + "…" : it.title}
              </Chip>
            ))}
            {labelItems.length > 4 && (
              <Chip variant="default" size="sm">+{labelItems.length - 4}</Chip>
            )}
          </div>
        </Card>
      )}

      {open && (
        <>
      {/* Pros/Cons */}
      <div className="pls-proscons">
        <Card style={{ padding: 16, background: "rgba(66,245,138,0.08)", border: "1px solid rgba(66,245,138,0.2)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <span style={{ width: 28, height: 28, borderRadius: 9999, background: "rgba(66,245,138,0.16)", display: "flex", alignItems: "center", justifyContent: "center", color: "#42f58a" }}>
              <Check size={16} strokeWidth={2.5} />
            </span>
            <span style={{ fontSize: 13, fontWeight: 600, color: "#42f58a", textTransform: "uppercase", letterSpacing: "0.06em" }}>Lo bueno</span>
          </div>
          <ul style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {(v.pros.length ? v.pros : ["No se detectaron puntos positivos claros."]).map((p: string, i: number) => (
              <li key={i} style={{ fontSize: 14, lineHeight: 1.6, color: "#f8fffb", display: "flex", alignItems: "flex-start", gap: 8 }}>
                <span style={{ width: 6, height: 6, borderRadius: 9999, background: "#42f58a", flexShrink: 0, marginTop: 5 }} />
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card style={{ padding: 16, background: "rgba(255,94,107,0.08)", border: "1px solid rgba(255,94,107,0.2)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <span style={{ width: 28, height: 28, borderRadius: 9999, background: "rgba(255,94,107,0.16)", display: "flex", alignItems: "center", justifyContent: "center", color: "#ff5e6b" }}>
              <AlertTriangle size={16} strokeWidth={2.5} />
            </span>
            <span style={{ fontSize: 13, fontWeight: 600, color: "#ff5e6b", textTransform: "uppercase", letterSpacing: "0.06em" }}>A tener en cuenta</span>
          </div>
          <ul style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {(v.cons.length ? v.cons : ["No se detectaron alertas importantes."]).map((c: string, i: number) => (
              <li key={i} style={{ fontSize: 14, lineHeight: 1.6, color: "#f8fffb", display: "flex", alignItems: "flex-start", gap: 8 }}>
                <span style={{ width: 6, height: 6, borderRadius: 9999, background: "#ff5e6b", flexShrink: 0, marginTop: 5 }} />
                <span>{c}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Simple Tip */}
      <Card style={{ padding: 16, background: "rgba(94,255,148,0.08)", border: "1px solid rgba(94,255,148,0.2)" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
          <span style={{ width: 32, height: 32, borderRadius: 9999, background: "rgba(94,255,148,0.18)", display: "flex", alignItems: "center", justifyContent: "center", color: "#5eff94", flexShrink: 0 }}>
            <Sparkles size={18} strokeWidth={2} />
          </span>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#5eff94", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 4 }}>Consejo simple</div>
            <p style={{ fontSize: 14, lineHeight: 1.6, color: "#c4e4d8" }}>{v.better_alternatives_tip}</p>
          </div>
        </div>
      </Card>

      {v.score_breakdown.length > 0 && (
        <Card style={{ padding: 16 }}>
          <div className="pls-eyebrow" style={{ marginBottom: 12 }}>Cómo se reparte el puntaje</div>
          <ScoreBreakdownChart
            items={v.score_breakdown.map((b) => ({ label: b.label, points: b.points, dimension: b.dimension }))}
          />
        </Card>
      )}
        </>
      )}

      {/* Explain buttons */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <Button variant="ghost" size="sm" onClick={() => onExplain("score")}>
          <Info size={14} strokeWidth={2} /> ¿Qué significa el puntaje?
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onExplain("nutrition")}>
          <Sparkles size={14} strokeWidth={2} /> Cómo leer nutrición
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onExplain("ingredients")}>
          <Sparkles size={14} strokeWidth={2} /> Cómo leer ingredientes
        </Button>
      </div>
    </div>
  );
}

function NutritionTab({ result, onExplain }: { result: ScanResult; onExplain: ExplainFn }) {
  const na = result.nutrition_analysis;
  const per100 = na.per_100_units;
  type NutGroup = "good" | "limit" | "base";
  const groupMeta: Record<NutGroup, { title: string; tone: string }> = {
    good: { title: "Destaca a tu favor", tone: "#42f58a" },
    limit: { title: "A moderar", tone: "#ffbf3d" },
    base: { title: "Base energética", tone: "#8ab9a8" },
  };
  const groupOf: Record<string, NutGroup> = {
    dietary_fiber_g: "good",
    protein_g: "good",
    saturated_fat_g: "limit",
    total_sugars_g: "limit",
    added_sugars_g: "limit",
    sodium_mg: "limit",
    energy_kcal: "base",
    total_fat_g: "base",
    total_carbohydrate_g: "base",
  };
  const displayKeys = [
    { key: "energy_kcal", label: "Energía", unit: "kcal", color: "#f8fffb" },
    { key: "total_fat_g", label: "Grasa total", unit: "g", color: "#ffbf3d" },
    { key: "saturated_fat_g", label: "Grasa saturada", unit: "g", color: "#ff5e6b" },
    { key: "total_carbohydrate_g", label: "Carbohidratos", unit: "g", color: "#3dd6ff" },
    { key: "total_sugars_g", label: "Azúcares", unit: "g", color: "#ff5e6b" },
    { key: "added_sugars_g", label: "Azúcares añadidos", unit: "g", color: "#ff5e6b" },
    { key: "dietary_fiber_g", label: "Fibra", unit: "g", color: "#42f58a" },
    { key: "protein_g", label: "Proteína", unit: "g", color: "#5eff94" },
    { key: "sodium_mg", label: "Sodio", unit: "mg", color: "#ff5e6b" },
  ].filter((n) => per100[n.key as keyof typeof per100] !== null);
  const groups: NutGroup[] = ["good", "limit", "base"];
  const barToneOf = (key: string): NutrientBarTone => {
    const g = groupOf[key];
    if (g === "good") return "positive";
    if (g === "limit") return "high";
    return "moderate";
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Card style={{ padding: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, marginBottom: 16 }}>
          <div style={{ padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(248,255,251,0.08)" }}>
            <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#8ab9a8" }}>Porción</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "#f8fffb", marginTop: 4 }}>{na.serving_size || "—"}</div>
          </div>
          <div style={{ padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(248,255,251,0.08)" }}>
            <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#8ab9a8" }}>Por envase</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "#f8fffb", marginTop: 4 }}>{na.servings_per_container ? `${na.servings_per_container} porciones` : "—"}</div>
          </div>
          <div style={{ padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(248,255,251,0.08)" }}>
            <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#8ab9a8" }}>Base</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "#f8fffb", marginTop: 4 }}>Por 100g</div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {(["good", "limit", "base"] as const).map((group) => {
            const rows = displayKeys.filter((n) => groupOf[n.key] === group);
            if (rows.length === 0) return null;
            const meta = groupMeta[group];
            return (
              <div key={group}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 9999, background: meta.tone }} />
                  <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: meta.tone }}>
                    {meta.title}
                  </span>
                </div>
                <NutrientBars
                  items={rows.map((nut) => ({
                    key: nut.key,
                    label: nut.label,
                    value: (per100[nut.key as keyof typeof per100] as number | null) ?? null,
                    unit: nut.unit,
                    tone: barToneOf(nut.key),
                  }))}
                />
              </div>
            );
          })}
        </div>
      </Card>

      <Card style={{ padding: 16, background: "rgba(61,214,255,0.08)", border: "1px solid rgba(61,214,255,0.2)" }}>
        <Button variant="ghost" size="sm" onClick={() => onExplain("nutrition")} style={{ width: "100%", justifyContent: "flex-start" }}>
          <Info size={16} strokeWidth={2} /> Cómo leer estos valores
        </Button>
      </Card>
    </div>
  );
}

const INGREDIENTS_PREVIEW = 6;

function IngredientsTab({
  result,
  onOpenSheet,
  onExplain,
}: {
  result: ScanResult;
  onOpenSheet: (sheet: SheetState) => void;
  onExplain: ExplainFn;
}) {
  const items = result.ingredients_audit;
  const toneMap: Record<string, "success" | "warning" | "danger" | "default"> = {
    beneficial: "success",
    caution: "warning",
    harmful: "danger",
    neutral: "default",
  };
  const ratingCounts = items.reduce(
    (acc, ing) => {
      acc[ing.rating] = (acc[ing.rating] ?? 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );
  const pieSlices = [
    { label: "Beneficiosos", value: ratingCounts.beneficial ?? 0, color: "#42f58a" },
    { label: "Con precaución", value: ratingCounts.caution ?? 0, color: "#ffbf3d" },
    { label: "Alerta roja", value: ratingCounts.harmful ?? 0, color: "#ff5e6b" },
    { label: "Neutros", value: ratingCounts.neutral ?? 0, color: "#8ab9a8" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {items.length === 0 ? (
        <Card style={{ padding: 32, textAlign: "center" }}>
          <Sparkles size={48} style={{ color: "#8ab9a8", marginBottom: 16 }} />
          <p style={{ color: "#c4e4d8", marginBottom: 16 }}>No se detectaron ingredientes</p>
          <p style={{ fontSize: 13, color: "#8ab9a8" }}>Intenta una foto más clara de la lista de ingredientes.</p>
        </Card>
      ) : (
        <>
          <Card style={{ padding: 16 }}>
            <div className="pls-eyebrow" style={{ marginBottom: 10 }}>Perfil de ingredientes</div>
            <PieChart3D slices={pieSlices} caption="Clasificación de la lista leída" />
          </Card>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, overflowX: "clip" }}>
            {items.map((ing, idx) => {
            const barColor =
              ing.rating === "beneficial" ? "#42f58a" : ing.rating === "caution" ? "#ffbf3d" : ing.rating === "harmful" ? "#ff5e6b" : "#8ab9a8";
            return (
              <motion.button
                key={`${ing.raw_name}-${idx}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx, 10) * 0.03, type: "spring", stiffness: 260, damping: 22 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => onOpenSheet({ kind: "ingredient", index: idx })}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  width: "100%",
                  padding: "12px 14px",
                  borderRadius: 18,
                  textAlign: "left",
                  cursor: "pointer",
                  background: "linear-gradient(160deg, rgba(255,255,255,0.06), rgba(255,255,255,0.025))",
                  border: "1px solid rgba(248,255,251,0.08)",
                  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.05)",
                  overflow: "hidden",
                }}
              >
                <span style={{ width: 4, alignSelf: "stretch", borderRadius: 9999, background: barColor, flexShrink: 0 }} />
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 9999,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 12,
                    fontWeight: 800,
                    fontVariantNumeric: "tabular-nums",
                    color: "#8ab9a8",
                    background: "rgba(255,255,255,0.06)",
                    flexShrink: 0,
                  }}
                >
                  {idx + 1}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 14.5, fontWeight: 600, color: "#f8fffb", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {ing.raw_name}
                  </span>
                  <span style={{ display: "block", fontSize: 11.5, color: "#8ab9a8", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {ing.normalized_name || "No clasificado"}
                  </span>
                </span>
                <Chip variant={toneMap[ing.rating] || "default"} size="sm">{ing.rating}</Chip>
                <ChevronRight size={16} strokeWidth={2.5} style={{ color: "#8ab9a8", flexShrink: 0 }} />
              </motion.button>
            );
            })}
          </div>
        </>
      )}

      <Card style={{ padding: 16, background: "rgba(61,214,255,0.08)", border: "1px solid rgba(61,214,255,0.2)" }}>
        <Button variant="ghost" size="sm" onClick={() => onExplain("ingredients")} style={{ width: "100%", justifyContent: "flex-start" }}>
          <Info size={16} strokeWidth={2} /> Cómo leer esta lista
        </Button>
      </Card>
    </div>
  );
}

type RadarSectionKey =
  | "active_recalls"
  | "banned_or_restricted_countries"
  | "lab_tests_and_studies"
  | "recent_news";

const RADAR_TAB_SECTIONS: {
  key: RadarSectionKey;
  title: string;
  tone: "danger" | "warning" | "info";
  icon: typeof AlertTriangle;
}[] = [
  { key: "active_recalls", title: "Retiros activos", tone: "danger", icon: AlertTriangle },
  { key: "banned_or_restricted_countries", title: "Prohibiciones y restricciones", tone: "warning", icon: AlertTriangle },
  { key: "lab_tests_and_studies", title: "Estudios y análisis", tone: "info", icon: Sparkles },
  { key: "recent_news", title: "Noticias relacionadas", tone: "info", icon: Sparkles },
];

const TONE_THEME = {
  danger: { bg: "rgba(255,94,107,0.08)", border: "rgba(255,94,107,0.24)", ink: "#ff5e6b", chip: "danger" as const },
  warning: { bg: "rgba(255,191,61,0.08)", border: "rgba(255,191,61,0.24)", ink: "#ffbf3d", chip: "warning" as const },
  info: { bg: "rgba(61,214,255,0.07)", border: "rgba(61,214,255,0.22)", ink: "#3dd6ff", chip: "info" as const },
};

function shortDate(value: string): string {
  try {
    const d = new Date(value.length <= 7 ? `${value}-01` : value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return value;
  }
}

function RadarItemCard({
  item,
  index,
  section,
  theme,
  onOpenSheet,
}: {
  item: IntelItem;
  index: number;
  section: RadarSectionKey;
  theme: (typeof TONE_THEME)[keyof typeof TONE_THEME];
  onOpenSheet: (sheet: SheetState) => void;
}) {
  return (
    <motion.button
      className="pls-snap-item"
      initial={{ opacity: 0, y: 12, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 22 }}
      onClick={() => onOpenSheet({ kind: "radar", section, index })}
      whileTap={{ scale: 0.96 }}
      whileHover={{ y: -4 }}
      style={{
        width: "100%",
        textAlign: "left",
        padding: "14px 16px",
        borderRadius: 22,
        background: "linear-gradient(160deg, rgba(255,255,255,0.07), rgba(255,255,255,0.03))",
        border: "1px solid rgba(248,255,251,0.10)",
        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.06), 0 14px 32px -20px rgba(0,0,0,0.7)",
        cursor: "pointer",
        display: "block",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
        <Chip variant={theme.chip} size="sm">{item.sentiment}</Chip>
        <span style={{ fontSize: 11, color: "#8ab9a8" }}>{shortDate(item.date)}</span>
        {item.source_name ? (
          <span
            style={{
              fontSize: 11,
              color: "#8ab9a8",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              maxWidth: 140,
            }}
          >
            {item.source_name}
          </span>
        ) : null}
      </div>
      <div style={{ fontSize: 14, fontWeight: 600, color: "#f8fffb", marginBottom: 4, lineHeight: 1.4 }}>{item.title}</div>
      <div style={{ fontSize: 12.5, color: "#c4e4d8", lineHeight: 1.6 }}>{item.summary}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8, fontSize: 12, fontWeight: 600, color: "#5eff94" }}>
        Ver detalle <ChevronRight size={14} strokeWidth={2.5} />
      </div>
    </motion.button>
  );
}

function RadarTab({
  result,
  meta,
  onOpenSheet,
  onExplain,
}: {
  result: ScanResult;
  meta: ResultEnvelope["meta"];
  onOpenSheet: (sheet: SheetState) => void;
  onExplain: ExplainFn;
}) {
  const g = result.global_intelligence;
  const totalFindings = RADAR_TAB_SECTIONS.reduce((sum, s) => sum + g[s.key].length, 0);
  const sparkPoints: SentimentPoint[] = RADAR_TAB_SECTIONS.flatMap((s) => g[s.key])
    .filter((it) => Boolean(it.date))
    .map((it) => ({ date: it.date, sentiment: it.sentiment }));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {meta.demo ? (
        <Card style={{ padding: 14, background: "rgba(155,176,255,0.1)", border: "1px solid rgba(155,176,255,0.3)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#9bb0ff", fontSize: 13, fontWeight: 600 }}>
            <Sparkles size={18} strokeWidth={2} />
            <span>Ejemplo de demostración: datos ficticios para que explores la app.</span>
          </div>
        </Card>
      ) : null}

      {sparkPoints.length > 0 && (
        <Card style={{ padding: 16 }}>
          <div className="pls-eyebrow" style={{ marginBottom: 10 }}>Línea de tiempo del radar</div>
          <RadarSpark points={sparkPoints} />
        </Card>
      )}

      {totalFindings === 0 ? (
        <Card style={{ padding: 28, textAlign: "center" }}>
          <ShieldCheck size={44} style={{ color: "#42f58a", marginBottom: 14 }} />
          <p style={{ color: "#f8fffb", fontWeight: 600, marginBottom: 6 }}>Sin alertas detectadas</p>
          <p style={{ fontSize: 13, color: "#8ab9a8", lineHeight: 1.6 }}>
            No encontramos retiros, restricciones ni noticias verificadas relacionadas con este producto.
          </p>
        </Card>
      ) : (
        RADAR_TAB_SECTIONS.map((section) => {
          const items = g[section.key];
          if (items.length === 0) return null;
          const theme = TONE_THEME[section.tone];
          const Icon = section.icon;
          return (
            <Card key={section.key} style={{ padding: 16, background: theme.bg, border: `1px solid ${theme.border}` }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                <span
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 10,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "rgba(255,255,255,0.06)",
                    color: theme.ink,
                    flexShrink: 0,
                  }}
                >
                  <Icon size={18} strokeWidth={2} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 650, color: theme.ink }}>{section.title}</div>
                  <div style={{ fontSize: 12, color: "#8ab9a8" }}>
                    {items.length} {items.length === 1 ? "resultado" : "resultados"}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, overflowX: "clip" }}>
                {items.map((item, i) => (
                  <RadarItemCard
                    key={`${section.key}-${i}`}
                    item={item}
                    index={i}
                    section={section.key}
                    theme={theme}
                    onOpenSheet={onOpenSheet}
                  />
                ))}
              </div>
            </Card>
          );
        })
      )}

      <Card style={{ padding: 16, background: "rgba(61,214,255,0.08)", border: "1px solid rgba(61,214,255,0.2)" }}>
        <Button variant="ghost" size="sm" onClick={() => onExplain("radar")} style={{ width: "100%", justifyContent: "flex-start" }}>
          <Info size={16} strokeWidth={2} /> Qué son las alertas y cómo funcionan
        </Button>
      </Card>
    </div>
  );
}

export default ResultView;