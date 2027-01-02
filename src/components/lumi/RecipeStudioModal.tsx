"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  X,
  RefreshCw,
  Clock,
  Users,
  ChefHat,
  Check,
  ShoppingCart,
  ExternalLink,
  Loader2,
  Globe,
  Play,
} from "lucide-react";
import type { RecipeProfile } from "@/lib/recipes/engine";
import { usePrefs } from "@/components/providers";

interface RecipeStudioModalProps {
  open: boolean;
  onClose: () => void;
  cartTitles: string[];
  onRecipeViewed?: () => void;
}

export function RecipeStudioModal({
  open,
  onClose,
  cartTitles,
  onRecipeViewed,
}: RecipeStudioModalProps) {
  const { lang } = usePrefs();
  const es = lang === "es";

  const [recipes, setRecipes] = useState<RecipeProfile[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detectedIngs, setDetectedIngs] = useState<string[]>([]);
  const seenIdsRef = useRef<string[]>([]);

  const fetchBatch = useCallback(
    async (excludeIds: string[]) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/recipes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cartTitles,
            excludeIds,
            limit: 4,
            lang,
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          recipes: RecipeProfile[];
          cartIngredients: string[];
        };
        if (!data.recipes || data.recipes.length === 0) {
          // Si ya vimos todo, reinicia el pool de exclusión y pide otra ronda
          if (excludeIds.length > 0) {
            seenIdsRef.current = [];
            await fetchBatch([]);
            return;
          }
          setError(es ? "No pudimos cargar recetas en este momento." : "Could not load recipes right now.");
          return;
        }
        setRecipes(data.recipes);
        setDetectedIngs(data.cartIngredients ?? []);
        setSelectedIdx(0);
        seenIdsRef.current = [
          ...new Set([...excludeIds, ...data.recipes.map((r) => r.id)]),
        ].slice(-40);
        onRecipeViewed?.();
      } catch {
        setError(es ? "Sin conexión para consultar recetas." : "Network error while fetching recipes.");
      } finally {
        setLoading(false);
      }
    },
    [cartTitles, lang, es, onRecipeViewed],
  );

  useEffect(() => {
    if (!open) return;
    seenIdsRef.current = [];
    void fetchBatch([]);
  }, [open, fetchBatch]);

  const active = recipes[selectedIdx] ?? null;

  const handleAnother = () => {
    // Si hay otra opción cargada en el lote, cicla primero; al llegar al final trae un lote nuevo de países
    if (selectedIdx + 1 < recipes.length) {
      setSelectedIdx((i) => i + 1);
      onRecipeViewed?.();
      return;
    }
    void fetchBatch(seenIdsRef.current);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 105,
            background: "rgba(4,16,13,0.78)",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
          }}
        >
          <motion.div
            initial={{ y: 50, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 50, opacity: 0 }}
            transition={{ type: "spring", stiffness: 310, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={es ? "Recetas con tu carrito" : "Recipes from your cart"}
            style={{
              width: "100%",
              maxWidth: 580,
              maxHeight: "90dvh",
              display: "flex",
              flexDirection: "column",
              borderRadius: "28px 28px 0 0",
              background: "linear-gradient(180deg, #0f2922 0%, #071612 100%)",
              border: "1px solid rgba(94,255,148,0.24)",
              borderBottom: "none",
              overflow: "hidden",
              boxShadow: "0 -20px 56px rgba(0,0,0,0.7)",
            }}
          >
            {/* Header fijo */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "14px 18px",
                borderBottom: "1px solid rgba(248,255,251,0.09)",
                flexShrink: 0,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <ChefHat size={20} color="#5eff94" />
                <div>
                  <div className="pls-display" style={{ fontSize: 16, fontWeight: 780, color: "#f8fffb" }}>
                    {es ? "Cocina con Lumi" : "Cook with Lumi"}
                  </div>
                  <div style={{ fontSize: 11, color: "#8ab9a8" }}>
                    {detectedIngs.length > 0
                      ? es
                        ? `Usando: ${detectedIngs.slice(0, 4).join(", ")}`
                        : `Using: ${detectedIngs.slice(0, 4).join(", ")}`
                      : es
                        ? "Recetas globales de 25+ países"
                        : "Global recipes from 25+ countries"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={es ? "Cerrar" : "Close"}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 9999,
                  border: "1px solid rgba(248,255,251,0.16)",
                  background: "rgba(255,255,255,0.06)",
                  color: "#c4e4d8",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Contenido desplazable */}
            <div style={{ flex: 1, overflowY: "auto", padding: "14px 18px 20px" }}>
              {loading ? (
                <div style={{ padding: "56px 16px", textAlign: "center", color: "#9fd8c2" }}>
                  <Loader2 size={32} style={{ color: "#5eff94", margin: "0 auto 12px", animation: "spin 1s linear infinite" }} />
                  <div style={{ fontSize: 14, fontWeight: 650 }}>
                    {es ? "Buscando recetas de todo el mundo…" : "Finding recipes from around the world…"}
                  </div>
                </div>
              ) : error ? (
                <div style={{ padding: "40px 16px", textAlign: "center", color: "#ffbf3d" }}>
                  <p style={{ fontSize: 14, marginBottom: 14 }}>{error}</p>
                  <button
                    type="button"
                    onClick={() => void fetchBatch([])}
                    style={primaryBtnStyle}
                  >
                    {es ? "Reintentar" : "Retry"}
                  </button>
                </div>
              ) : active ? (
                <>
                  {/* Selector de múltiples recetas cuando hay opciones */}
                  {recipes.length > 1 && (
                    <div style={{ display: "flex", gap: 6, overflowX: "auto", marginBottom: 12, paddingBottom: 2 }}>
                      {recipes.map((r, i) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedIdx(i)}
                          style={{
                            flexShrink: 0,
                            padding: "6px 12px",
                            borderRadius: 9999,
                            border: i === selectedIdx ? "1px solid #5eff94" : "1px solid rgba(248,255,251,0.14)",
                            background: i === selectedIdx ? "rgba(94,255,148,0.16)" : "rgba(255,255,255,0.04)",
                            color: i === selectedIdx ? "#5eff94" : "#c4e4d8",
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {r.flag} {r.country}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Foto HD del plato */}
                  <div
                    style={{
                      position: "relative",
                      width: "100%",
                      aspectRatio: "16 / 10",
                      borderRadius: 22,
                      overflow: "hidden",
                      border: "1px solid rgba(248,255,251,0.14)",
                      marginBottom: 14,
                      background: "#0a1f1a",
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={active.imageUrl}
                      alt={active.title}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        background: "linear-gradient(180deg, rgba(0,0,0,0.05) 45%, rgba(6,21,18,0.92) 100%)",
                      }}
                    />
                    <div style={{ position: "absolute", top: 10, left: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <span style={photoBadgeStyle}>
                        {active.flag} {active.country}
                      </span>
                      <span style={{ ...photoBadgeStyle, borderColor: active.showMissingRuleApplied ? "#5eff94" : "rgba(255,255,255,0.25)", color: active.showMissingRuleApplied ? "#5eff94" : "#f8fffb" }}>
                        {active.showMissingRuleApplied
                          ? es ? `${active.matchPct}% compatible` : `${active.matchPct}% match`
                          : es ? "Inspiración global" : "Global inspiration"}
                      </span>
                    </div>
                    <div style={{ position: "absolute", bottom: 12, left: 14, right: 14 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "#5eff94" }}>
                        {active.category}
                      </div>
                      <h2 className="pls-display" style={{ fontSize: 21, fontWeight: 800, color: "#f8fffb", margin: "2px 0 0", lineHeight: 1.2 }}>
                        {active.title}
                      </h2>
                    </div>
                  </div>

                  {/* Metadata compacta */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 14 }}>
                    <div style={metaCardStyle}>
                      <Clock size={14} color="#3dd6ff" />
                      <span style={metaValueStyle}>{active.prepTime}</span>
                      <span style={metaLabelStyle}>{es ? "Tiempo" : "Time"}</span>
                    </div>
                    <div style={metaCardStyle}>
                      <ChefHat size={14} color="#5eff94" />
                      <span style={metaValueStyle}>{active.difficulty}</span>
                      <span style={metaLabelStyle}>{es ? "Nivel" : "Level"}</span>
                    </div>
                    <div style={metaCardStyle}>
                      <Users size={14} color="#ffbf3d" />
                      <span style={metaValueStyle}>{active.servings}</span>
                      <span style={metaLabelStyle}>{es ? "Porciones" : "Servings"}</span>
                    </div>
                  </div>

                  {/* Background / historia cultural */}
                  <div style={sectionCardStyle}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                      <Globe size={14} color="#5eff94" />
                      <span style={sectionTitleStyle}>{es ? "Origen e historia" : "Origin & background"}</span>
                    </div>
                    <p style={{ fontSize: 13, lineHeight: 1.6, color: "#d7eee5", margin: 0 }}>
                      {active.background}
                    </p>
                  </div>

                  {/* Lista de ingredientes (regla estricta ≤15% para marcar faltantes) */}
                  <div style={sectionCardStyle}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                      <span style={sectionTitleStyle}>
                        {es ? `Ingredientes (${active.ingredients.length})` : `Ingredients (${active.ingredients.length})`}
                      </span>
                      {active.showMissingRuleApplied && active.missingToShow.length > 0 && (
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 750,
                            padding: "2px 8px",
                            borderRadius: 9999,
                            background: "rgba(255,191,61,0.16)",
                            border: "1px solid #ffbf3d",
                            color: "#ffbf3d",
                          }}
                        >
                          {es ? `Te falta ${active.missingToShow.length} (≤15%)` : `${active.missingToShow.length} missing (≤15%)`}
                        </span>
                      )}
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {active.ingredients.map((ing, i) => {
                        const isMarkedMissing =
                          active.showMissingRuleApplied &&
                          active.missingToShow.some((m) => m.name === ing.name);
                        return (
                          <div
                            key={`${ing.name}-${i}`}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              fontSize: 13,
                              color: isMarkedMissing ? "#ffdf91" : "#e6f5ee",
                              padding: "6px 8px",
                              borderRadius: 10,
                              background: isMarkedMissing
                                ? "rgba(255,191,61,0.1)"
                                : ing.have
                                  ? "rgba(94,255,148,0.08)"
                                  : "rgba(255,255,255,0.03)",
                            }}
                          >
                            {isMarkedMissing ? (
                              <ShoppingCart size={13} color="#ffbf3d" style={{ flexShrink: 0 }} />
                            ) : ing.have ? (
                              <Check size={14} color="#5eff94" style={{ flexShrink: 0 }} />
                            ) : (
                              <span style={{ width: 6, height: 6, borderRadius: 9999, background: "#8ab9a8", flexShrink: 0, marginLeft: 3 }} />
                            )}
                            <span style={{ flex: 1 }}>{ing.name}</span>
                            {ing.measure && <span style={{ fontSize: 11.5, color: "#8ab9a8" }}>{ing.measure}</span>}
                            {isMarkedMissing && (
                              <span style={{ fontSize: 10, fontWeight: 700, color: "#ffbf3d" }}>
                                {es ? "FALTA" : "NEED"}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Pasos de preparación */}
                  {active.instructions.length > 0 && (
                    <div style={sectionCardStyle}>
                      <div style={{ ...sectionTitleStyle, marginBottom: 8 }}>
                        {es ? "Preparación" : "Instructions"}
                      </div>
                      <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 8 }}>
                        {active.instructions.map((step, i) => (
                          <li key={i} style={{ fontSize: 13, lineHeight: 1.55, color: "#d7eee5" }}>
                            {step}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {/* Enlaces de fuente / video */}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", fontSize: 11.5, color: "#8ab9a8" }}>
                    <span>{es ? "Fuente:" : "Source:"} {active.sourceName}</span>
                    <div style={{ display: "flex", gap: 10 }}>
                      {active.videoUrl && (
                        <a href={active.videoUrl} target="_blank" rel="noreferrer noopener" style={linkStyle}>
                          <Play size={13} /> {es ? "Video" : "Video"}
                        </a>
                      )}
                      {active.sourceUrl && (
                        <a href={active.sourceUrl} target="_blank" rel="noreferrer noopener" style={linkStyle}>
                          <ExternalLink size={13} /> {es ? "Receta original" : "Original"}
                        </a>
                      )}
                    </div>
                  </div>
                </>
              ) : null}
            </div>

            {/* Footer con botón prominente Otra receta */}
            <div
              style={{
                padding: "12px 18px calc(env(safe-area-inset-bottom, 0px) + 14px)",
                borderTop: "1px solid rgba(248,255,251,0.09)",
                background: "rgba(7,22,18,0.96)",
                display: "flex",
                gap: 10,
                flexShrink: 0,
              }}
            >
              <button
                type="button"
                disabled={loading}
                onClick={handleAnother}
                style={{ ...primaryBtnStyle, flex: 1, justifyContent: "center" }}
              >
                <RefreshCw size={16} className={loading ? "animate-spin" : undefined} />
                {es ? "Otra receta" : "Another recipe"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const photoBadgeStyle: React.CSSProperties = {
  padding: "4px 10px",
  borderRadius: 9999,
  background: "rgba(6,21,18,0.82)",
  border: "1px solid rgba(248,255,251,0.22)",
  color: "#f8fffb",
  fontSize: 11.5,
  fontWeight: 700,
};

const metaCardStyle: React.CSSProperties = {
  padding: "10px 8px",
  borderRadius: 14,
  background: "rgba(255,255,255,0.04)",
  border: "1px solid rgba(248,255,251,0.08)",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 2,
};

const metaValueStyle: React.CSSProperties = { fontSize: 13.5, fontWeight: 750, color: "#f8fffb" };
const metaLabelStyle: React.CSSProperties = { fontSize: 10.5, color: "#8ab9a8" };

const sectionCardStyle: React.CSSProperties = {
  padding: 14,
  borderRadius: 18,
  background: "rgba(255,255,255,0.035)",
  border: "1px solid rgba(248,255,251,0.08)",
  marginBottom: 12,
};

const sectionTitleStyle: React.CSSProperties = {
  fontSize: 11.5,
  fontWeight: 750,
  textTransform: "uppercase",
  letterSpacing: "0.07em",
  color: "#5eff94",
};

const linkStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  color: "#5eff94",
  fontWeight: 700,
  textDecoration: "none",
};

const primaryBtnStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  padding: "12px 18px",
  borderRadius: 9999,
  border: "none",
  background: "linear-gradient(135deg, #6dff9f 0%, #3ee884 100%)",
  color: "#05230f",
  fontSize: 14.5,
  fontWeight: 800,
  cursor: "pointer",
  boxShadow: "0 8px 22px -10px rgba(94,255,148,0.8)",
};

export default RecipeStudioModal;
