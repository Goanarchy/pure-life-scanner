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
  Heart,
  ChevronLeft,
  Flame,
  Star,
  Copy,
  CalendarPlus,
  Bell,
  Trash2,
} from "lucide-react";
import type { RecipeFilter, RecipeProfile } from "@/lib/recipes/engine";
import {
  WEEKDAYS,
  formatMealDate,
  loadMealPlan,
  nextDateForWeekday,
  removePlannedMeal,
  requestMealNotifications,
  scheduleMeal,
  type MealType,
  type PlannedMeal,
} from "@/lib/recipes/mealPlan";
import { usePrefs } from "@/components/providers";

interface RecipeStudioModalProps {
  open: boolean;
  onClose: () => void;
  cartTitles: string[];
  initialRecipe?: RecipeProfile | null;
  onRecipeViewed?: () => void;
  onMealScheduled?: (msg: string) => void;
}

const SAVED_KEY = "pls.recipes.saved";
type UIFilter = RecipeFilter | "saved" | "week";

function loadSavedRecipes(): RecipeProfile[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SAVED_KEY);
    return raw ? (JSON.parse(raw) as RecipeProfile[]) : [];
  } catch {
    return [];
  }
}

function saveSavedRecipes(list: RecipeProfile[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // ignore storage quota errors
  }
}

export function RecipeStudioModal({
  open,
  onClose,
  cartTitles,
  initialRecipe = null,
  onRecipeViewed,
  onMealScheduled,
}: RecipeStudioModalProps) {
  const { lang } = usePrefs();
  const es = lang === "es";

  const [recipes, setRecipes] = useState<RecipeProfile[]>([]);
  const [saved, setSaved] = useState<RecipeProfile[]>(() => loadSavedRecipes());
  const [plan, setPlan] = useState<PlannedMeal[]>(() => loadMealPlan());
  const [filter, setFilter] = useState<UIFilter>("all");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [possibleCount, setPossibleCount] = useState(0);
  const [possibleCapped, setPossibleCapped] = useState(false);
  const [countries, setCountries] = useState<{ country: string; flag: string }[]>([]);
  const [sourcesUsed, setSourcesUsed] = useState<string[]>([]);
  const [copiedNote, setCopiedNote] = useState(false);

  // Planificador inline
  const [plannerOpen, setPlannerOpen] = useState(false);
  const [pickDay, setPickDay] = useState<number>(new Date().getDay());
  const [pickMeal, setPickMeal] = useState<MealType>("lunch");
  const [notifEnabled, setNotifEnabled] = useState(false);

  const seenIdsRef = useRef<string[]>([]);

  useEffect(() => {
    if (typeof Notification !== "undefined") {
      setNotifEnabled(Notification.permission === "granted");
    }
  }, [open]);

  const fetchBatch = useCallback(
    async (excludeIds: string[], nextFilter: RecipeFilter, deep = false) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/recipes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cartTitles,
            excludeIds,
            filter: nextFilter,
            limit: deep ? 8 : 5,
            deep,
            lang,
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          recipes: RecipeProfile[];
          possibleCount?: number;
          possibleCapped?: boolean;
          countries?: { country: string; flag: string }[];
          sourcesUsed?: string[];
        };
        if (!data.recipes || data.recipes.length === 0) {
          if (excludeIds.length > 0) {
            seenIdsRef.current = [];
            await fetchBatch([], nextFilter, deep);
            return;
          }
          setError(es ? "No pudimos cargar recetas en este momento." : "Could not load recipes right now.");
          return;
        }
        setRecipes(data.recipes);
        setPossibleCount(data.possibleCount ?? data.recipes.length);
        setPossibleCapped(Boolean(data.possibleCapped));
        setCountries(data.countries ?? []);
        setSourcesUsed(data.sourcesUsed ?? []);
        setSelectedIdx(0);
        seenIdsRef.current = [
          ...new Set([...excludeIds, ...data.recipes.map((r) => r.id)]),
        ].slice(-80);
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
    setSaved(loadSavedRecipes());
    setPlan(loadMealPlan());
    setPlannerOpen(false);
    if (initialRecipe) {
      setRecipes([initialRecipe]);
      setSelectedIdx(0);
      setFilter("all");
      return;
    }
    seenIdsRef.current = [];
    setFilter("all");
    void fetchBatch([], "all", false);
  }, [open, initialRecipe, fetchBatch]);

  const activeList = filter === "saved" ? saved : filter === "week" ? [] : recipes;
  const active = filter === "week" ? null : activeList[selectedIdx] ?? null;
  const isSaved = active ? saved.some((s) => s.id === active.id) : false;

  const selectFilter = (f: UIFilter) => {
    setFilter(f);
    setSelectedIdx(0);
    setPlannerOpen(false);
    if (f !== "saved" && f !== "week") {
      void fetchBatch([], f, false);
    }
  };

  const toggleSave = () => {
    if (!active) return;
    const next = isSaved
      ? saved.filter((s) => s.id !== active.id)
      : [active, ...saved];
    setSaved(next);
    saveSavedRecipes(next);
  };

  const confirmSchedule = async () => {
    if (!active) return;
    const date = nextDateForWeekday(pickDay);
    const nextPlan = scheduleMeal(date, pickMeal, active);
    setPlan(nextPlan);
    // También la guarda en favoritas automáticamente
    if (!saved.some((s) => s.id === active.id)) {
      const nextSaved = [active, ...saved];
      setSaved(nextSaved);
      saveSavedRecipes(nextSaved);
    }
    setPlannerOpen(false);
    const mealLabel = pickMeal === "lunch" ? (es ? "Almuerzo" : "Lunch") : (es ? "Cena" : "Dinner");
    onMealScheduled?.(
      es
        ? `¡Agendado! ${formatMealDate(date, lang)} · ${mealLabel}: ${active.title}`
        : `Scheduled! ${formatMealDate(date, lang)} · ${mealLabel}: ${active.title}`,
    );
  };

  const enableNotifications = async () => {
    const ok = await requestMealNotifications();
    setNotifEnabled(ok);
  };

  const copyMissing = async () => {
    if (!active || active.missingToShow.length === 0) return;
    const text = active.missingToShow
      .map((m) => `${m.name}${m.measure ? ` (${m.measure})` : ""}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNote(true);
      window.setTimeout(() => setCopiedNote(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleAnother = () => {
    if (filter === "saved") {
      if (saved.length > 1) setSelectedIdx((i) => (i + 1) % saved.length);
      return;
    }
    if (filter === "week") {
      selectFilter("all");
      return;
    }
    if (selectedIdx + 1 < recipes.length) {
      setSelectedIdx((i) => i + 1);
      setPlannerOpen(false);
      onRecipeViewed?.();
      return;
    }
    void fetchBatch(seenIdsRef.current, filter, true);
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
              maxHeight: "93dvh",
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
            {/* Header */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "13px 16px",
                borderBottom: "1px solid rgba(248,255,251,0.09)",
                flexShrink: 0,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
                <ChefHat size={20} color="#5eff94" />
                <div style={{ minWidth: 0 }}>
                  <div className="pls-display" style={{ fontSize: 16, fontWeight: 780, color: "#f8fffb" }}>
                    {es ? "Cocina con Lumi" : "Cook with Lumi"}
                  </div>
                  <div style={{ fontSize: 11, color: "#8ab9a8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {sourcesUsed.length > 0
                      ? sourcesUsed.join(" + ")
                      : es
                        ? "Recetas globales de todo el mundo"
                        : "Global recipes worldwide"}
                  </div>
                </div>
              </div>
              <button type="button" onClick={onClose} aria-label={es ? "Cerrar" : "Close"} style={iconCircleBtn}>
                <X size={16} />
              </button>
            </div>

            {/* Banner: Tienes más de 30 recetas de X países + fila de banderas */}
            {filter !== "week" && filter !== "saved" && countries.length > 0 && (
              <div
                style={{
                  padding: "9px 16px",
                  background: "rgba(94,255,148,0.07)",
                  borderBottom: "1px solid rgba(94,255,148,0.16)",
                  flexShrink: 0,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 750, color: "#f8fffb" }}>
                    {possibleCapped
                      ? es
                        ? `Más de 30 recetas diferentes · ${countries.length} países`
                        : `30+ different recipes · ${countries.length} countries`
                      : es
                        ? `${possibleCount} recetas posibles · ${countries.length} países`
                        : `${possibleCount} possible recipes · ${countries.length} countries`}
                  </span>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void fetchBatch(seenIdsRef.current, filter === "all" ? "all" : filter, true)}
                    style={{
                      padding: "2px 8px",
                      borderRadius: 9999,
                      border: "1px solid rgba(94,255,148,0.45)",
                      background: "rgba(94,255,148,0.12)",
                      color: "#5eff94",
                      fontSize: 10.5,
                      fontWeight: 750,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {es ? "Explorar más" : "Explore more"}
                  </button>
                </div>
                <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", fontSize: 18, lineHeight: 1.2 }}>
                  {countries.map((c) => (
                    <span key={c.country} title={c.country} style={{ flexShrink: 0 }}>
                      {c.flag}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Filtros rápidos + Guardadas + Semana */}
            <div style={{ display: "flex", gap: 6, overflowX: "auto", padding: "9px 16px 6px", flexShrink: 0, scrollbarWidth: "none" }}>
              {(
                [
                  ["all", es ? "Todo" : "All"],
                  ["fast", es ? "Rápido" : "Fast"],
                  ["easy", es ? "Fácil" : "Easy"],
                  ["vegetarian", "Veggie"],
                  ["saved", `${es ? "Favoritas" : "Saved"} (${saved.length})`],
                  ["week", `${es ? "Semana" : "Week"} (${plan.length})`],
                ] as [UIFilter, string][]
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => selectFilter(k)}
                  style={{
                    flexShrink: 0,
                    padding: "6px 11px",
                    borderRadius: 9999,
                    border: filter === k ? "1px solid #5eff94" : "1px solid rgba(248,255,251,0.14)",
                    background: filter === k ? "rgba(94,255,148,0.16)" : "rgba(255,255,255,0.04)",
                    color: filter === k ? "#5eff94" : "#c4e4d8",
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Contenido */}
            <div style={{ flex: 1, overflowY: "auto", padding: "8px 16px 20px" }}>
              {filter === "week" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {/* Opt-in de notificaciones matutinas */}
                  {!notifEnabled && typeof Notification !== "undefined" && (
                    <button
                      type="button"
                      onClick={() => void enableNotifications()}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 7,
                        padding: "10px 14px",
                        borderRadius: 14,
                        border: "1px solid rgba(255,223,107,0.45)",
                        background: "rgba(255,223,107,0.12)",
                        color: "#ffdf6b",
                        fontSize: 12.5,
                        fontWeight: 750,
                        cursor: "pointer",
                      }}
                    >
                      <Bell size={15} />
                      {es ? "Activar aviso matutino en este dispositivo" : "Enable morning meal reminders"}
                    </button>
                  )}

                  {plan.length === 0 ? (
                    <div style={{ padding: "40px 16px", textAlign: "center", color: "#8ab9a8" }}>
                      <CalendarPlus size={36} style={{ margin: "0 auto 10px", opacity: 0.5 }} />
                      <p style={{ fontSize: 13.5, margin: 0 }}>
                        {es
                          ? "Aún no tienes comidas planeadas. Abre cualquier receta y toca 'Planificar' para asignarle un día."
                          : "No planned meals yet. Open any recipe and tap 'Plan' to assign it a day."}
                      </p>
                    </div>
                  ) : (
                    plan.map((m) => (
                      <div
                        key={m.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          padding: 10,
                          borderRadius: 16,
                          background: "rgba(255,255,255,0.04)",
                          border: "1px solid rgba(248,255,251,0.1)",
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={m.recipe.imageUrl}
                          alt={m.recipe.title}
                          style={{ width: 54, height: 54, borderRadius: 12, objectFit: "cover", flexShrink: 0 }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setRecipes([m.recipe]);
                            setSelectedIdx(0);
                            setFilter("all");
                          }}
                          style={{ flex: 1, minWidth: 0, textAlign: "left", background: "transparent", border: "none", padding: 0, cursor: "pointer" }}
                        >
                          <div style={{ fontSize: 11, fontWeight: 750, color: "#ffdf6b", textTransform: "uppercase" }}>
                            {formatMealDate(m.date, lang)} · {m.mealType === "lunch" ? (es ? "Almuerzo" : "Lunch") : (es ? "Cena" : "Dinner")}
                          </div>
                          <div style={{ fontSize: 14, fontWeight: 720, color: "#f8fffb", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {m.recipe.flag} {m.recipe.title}
                          </div>
                          <div style={{ fontSize: 11.5, color: "#5eff94", marginTop: 2 }}>
                            {es ? "Ver receta completa y video →" : "Open full recipe & video →"}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPlan(removePlannedMeal(m.id))}
                          aria-label={es ? "Quitar" : "Remove"}
                          style={{ ...iconCircleBtn, width: 32, height: 32, color: "#ff8c95" }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              ) : loading ? (
                <div style={{ padding: "56px 16px", textAlign: "center", color: "#9fd8c2" }}>
                  <Loader2 size={32} style={{ color: "#5eff94", margin: "0 auto 12px", animation: "spin 1s linear infinite" }} />
                  <div style={{ fontSize: 14, fontWeight: 650 }}>
                    {es ? "Analizando recetas de todo el mundo…" : "Analyzing recipes worldwide…"}
                  </div>
                </div>
              ) : filter === "saved" && saved.length === 0 ? (
                <div style={{ padding: "48px 16px", textAlign: "center", color: "#8ab9a8" }}>
                  <Heart size={36} style={{ margin: "0 auto 10px", opacity: 0.5 }} />
                  <p style={{ fontSize: 13.5, margin: 0 }}>
                    {es
                      ? "Toca el corazón en cualquier receta para guardarla aquí y planear tu semana."
                      : "Tap the heart on any recipe to save it here and plan your week."}
                  </p>
                </div>
              ) : error ? (
                <div style={{ padding: "40px 16px", textAlign: "center", color: "#ffbf3d" }}>
                  <p style={{ fontSize: 14, marginBottom: 14 }}>{error}</p>
                  <button type="button" onClick={() => void fetchBatch([], "all", false)} style={primaryBtnStyle}>
                    {es ? "Reintentar" : "Retry"}
                  </button>
                </div>
              ) : active ? (
                <>
                  {/* Selector de países en el lote */}
                  {activeList.length > 1 && (
                    <div style={{ display: "flex", gap: 6, overflowX: "auto", marginBottom: 10, paddingBottom: 2, scrollbarWidth: "none" }}>
                      {activeList.map((r, i) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            setSelectedIdx(i);
                            setPlannerOpen(false);
                          }}
                          style={{
                            flexShrink: 0,
                            padding: "5px 10px",
                            borderRadius: 9999,
                            border: i === selectedIdx ? "1px solid #3dd6ff" : "1px solid rgba(248,255,251,0.12)",
                            background: i === selectedIdx ? "rgba(61,214,255,0.14)" : "rgba(255,255,255,0.03)",
                            color: i === selectedIdx ? "#5ef2ff" : "#9fd8c2",
                            fontSize: 11.5,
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

                  {/* Foto HD + Favorito + Planificar */}
                  <div
                    style={{
                      position: "relative",
                      width: "100%",
                      aspectRatio: "16 / 10",
                      borderRadius: 22,
                      overflow: "hidden",
                      border: "1px solid rgba(248,255,251,0.14)",
                      marginBottom: 12,
                      background: "#0a1f1a",
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={active.imageUrl} alt={active.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0.08) 42%, rgba(6,21,18,0.92) 100%)" }} />
                    <div style={{ position: "absolute", top: 10, left: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <span style={photoBadgeStyle}>{active.flag} {active.country}</span>
                      {active.rating !== null && (
                        <span style={{ ...photoBadgeStyle, color: "#ffdf6b", display: "inline-flex", alignItems: "center", gap: 3 }}>
                          <Star size={11} fill="#ffdf6b" /> {active.rating}
                        </span>
                      )}
                    </div>
                    <div style={{ position: "absolute", top: 10, right: 10, display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => setPlannerOpen((p) => !p)}
                        aria-label={es ? "Planificar en la semana" : "Plan for week"}
                        style={{
                          height: 36,
                          padding: "0 11px",
                          borderRadius: 9999,
                          border: plannerOpen ? "1px solid #5eff94" : "1px solid rgba(255,255,255,0.28)",
                          background: "rgba(6,21,18,0.8)",
                          color: plannerOpen ? "#5eff94" : "#f8fffb",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        <CalendarPlus size={14} /> {es ? "Planificar" : "Plan"}
                      </button>
                      <button
                        type="button"
                        onClick={toggleSave}
                        aria-label={isSaved ? (es ? "Quitar de favoritas" : "Remove saved") : (es ? "Guardar receta" : "Save recipe")}
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 9999,
                          border: isSaved ? "1px solid #ff5e6b" : "1px solid rgba(255,255,255,0.28)",
                          background: "rgba(6,21,18,0.8)",
                          color: isSaved ? "#ff5e6b" : "#f8fffb",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                        }}
                      >
                        <Heart size={16} fill={isSaved ? "#ff5e6b" : "none"} />
                      </button>
                    </div>
                    <div style={{ position: "absolute", bottom: 12, left: 14, right: 14 }}>
                      <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "#5eff94" }}>
                        {active.category}
                      </div>
                      <h2 className="pls-display" style={{ fontSize: 20, fontWeight: 800, color: "#f8fffb", margin: "2px 0 0", lineHeight: 1.2 }}>
                        {active.title}
                      </h2>
                    </div>
                  </div>

                  {/* Planificador semanal desplegable */}
                  <AnimatePresence>
                    {plannerOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        style={{ overflow: "hidden", marginBottom: 10 }}
                      >
                        <div style={{ ...sectionCardStyle, marginBottom: 0, borderColor: "rgba(94,255,148,0.4)" }}>
                          <div style={{ ...sectionTitleStyle, marginBottom: 8 }}>
                            {es ? "Agendar en mi semana" : "Schedule this week"}
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 4, marginBottom: 10 }}>
                            {WEEKDAYS.map((w) => (
                              <button
                                key={w.day}
                                type="button"
                                onClick={() => setPickDay(w.day)}
                                style={{
                                  padding: "7px 2px",
                                  borderRadius: 10,
                                  border: pickDay === w.day ? "1px solid #5eff94" : "1px solid rgba(248,255,251,0.12)",
                                  background: pickDay === w.day ? "rgba(94,255,148,0.2)" : "rgba(255,255,255,0.03)",
                                  color: pickDay === w.day ? "#5eff94" : "#c4e4d8",
                                  fontSize: 11,
                                  fontWeight: 750,
                                  cursor: "pointer",
                                }}
                              >
                                {es ? w.es : w.en}
                              </button>
                            ))}
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 10 }}>
                            {(
                              [
                                ["lunch", es ? "Almuerzo" : "Lunch"],
                                ["dinner", es ? "Cena" : "Dinner"],
                              ] as [MealType, string][]
                            ).map(([mt, label]) => (
                              <button
                                key={mt}
                                type="button"
                                onClick={() => setPickMeal(mt)}
                                style={{
                                  padding: "8px 10px",
                                  borderRadius: 10,
                                  border: pickMeal === mt ? "1px solid #ffdf6b" : "1px solid rgba(248,255,251,0.12)",
                                  background: pickMeal === mt ? "rgba(255,223,107,0.16)" : "transparent",
                                  color: pickMeal === mt ? "#ffdf6b" : "#c4e4d8",
                                  fontSize: 12.5,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          <button type="button" onClick={() => void confirmSchedule()} style={{ ...primaryBtnStyle, width: "100%", justifyContent: "center", padding: "10px 14px", fontSize: 13 }}>
                            <CalendarPlus size={15} />
                            {es ? "Guardar y avisarme ese día" : "Save & remind me that day"}
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Barra de probabilidad */}
                  <div style={{ ...sectionCardStyle, padding: "10px 12px", marginBottom: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, marginBottom: 5 }}>
                      <span style={{ color: "#9fd8c2", fontWeight: 650 }}>
                        {es ? "Probabilidad de acierto con tu carrito" : "Cart match probability"}
                      </span>
                      <span style={{ color: "#5eff94", fontWeight: 800 }}>{active.probabilityPct}%</span>
                    </div>
                    <div style={{ height: 6, borderRadius: 9999, background: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
                      <div style={{ width: `${active.probabilityPct}%`, height: "100%", borderRadius: 9999, background: "linear-gradient(90deg, #3dd6ff, #5eff94)" }} />
                    </div>
                  </div>

                  {/* Metadata */}
                  <div style={{ display: "grid", gridTemplateColumns: active.caloriesPerServing ? "repeat(4,1fr)" : "repeat(3,1fr)", gap: 7, marginBottom: 10 }}>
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
                      <span style={metaLabelStyle}>{es ? "Porc." : "Serv."}</span>
                    </div>
                    {active.caloriesPerServing !== null && (
                      <div style={metaCardStyle}>
                        <Flame size={14} color="#ff8b4d" />
                        <span style={metaValueStyle}>{active.caloriesPerServing}</span>
                        <span style={metaLabelStyle}>kcal</span>
                      </div>
                    )}
                  </div>

                  {/* Botón de video destacado */}
                  {active.videoUrl && (
                    <a
                      href={active.videoUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8,
                        padding: "10px 14px",
                        borderRadius: 14,
                        background: "rgba(255,94,107,0.14)",
                        border: "1px solid rgba(255,94,107,0.4)",
                        color: "#ff9fa7",
                        fontSize: 13,
                        fontWeight: 750,
                        textDecoration: "none",
                        marginBottom: 10,
                      }}
                    >
                      <Play size={15} fill="#ff9fa7" />
                      {active.videoIsSearch
                        ? es ? "Ver video paso a paso en YouTube" : "Watch step-by-step on YouTube"
                        : es ? "Ver video oficial de la receta" : "Watch official recipe video"}
                    </a>
                  )}

                  {/* Origen e historia */}
                  <div style={sectionCardStyle}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                      <Globe size={14} color="#5eff94" />
                      <span style={sectionTitleStyle}>{es ? "Origen e historia" : "Origin & background"}</span>
                    </div>
                    <p style={{ fontSize: 13, lineHeight: 1.58, color: "#d7eee5", margin: 0 }}>{active.background}</p>
                  </div>

                  {/* Ingredientes (regla ≤15%) */}
                  <div style={sectionCardStyle}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                      <span style={sectionTitleStyle}>
                        {es ? `Ingredientes (${active.ingredients.length})` : `Ingredients (${active.ingredients.length})`}
                      </span>
                      {active.showMissingRuleApplied && active.missingToShow.length > 0 && (
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ fontSize: 10.5, fontWeight: 750, padding: "2px 8px", borderRadius: 9999, background: "rgba(255,191,61,0.16)", border: "1px solid #ffbf3d", color: "#ffbf3d" }}>
                            {es ? `Falta ${active.missingToShow.length} (≤15%)` : `${active.missingToShow.length} missing (≤15%)`}
                          </span>
                          <button
                            type="button"
                            onClick={() => void copyMissing()}
                            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 9999, border: "1px solid rgba(94,255,148,0.4)", background: "rgba(94,255,148,0.12)", color: "#5eff94", cursor: "pointer" }}
                          >
                            <Copy size={11} />
                            {copiedNote ? (es ? "¡Copiado!" : "Copied!") : (es ? "Copiar" : "Copy")}
                          </button>
                        </div>
                      )}
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      {active.ingredients.map((ing, i) => {
                        const isMarkedMissing =
                          active.showMissingRuleApplied &&
                          active.missingToShow.some((m) => m.name.toLowerCase() === ing.name.toLowerCase());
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
                              background: isMarkedMissing ? "rgba(255,191,61,0.1)" : ing.have ? "rgba(94,255,148,0.08)" : "rgba(255,255,255,0.03)",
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
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Pasos */}
                  {active.instructions.length > 0 && (
                    <div style={sectionCardStyle}>
                      <div style={{ ...sectionTitleStyle, marginBottom: 8 }}>{es ? "Preparación" : "Instructions"}</div>
                      <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 8 }}>
                        {active.instructions.map((step, i) => (
                          <li key={i} style={{ fontSize: 13, lineHeight: 1.55, color: "#d7eee5" }}>{step}</li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {/* Enlace original */}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", fontSize: 11.5, color: "#8ab9a8" }}>
                    <span>{es ? "Fuente:" : "Source:"} {active.sourceName}</span>
                    {active.sourceUrl && (
                      <a href={active.sourceUrl} target="_blank" rel="noreferrer noopener" style={linkStyle}>
                        <ExternalLink size={13} /> {es ? "Original" : "Original"}
                      </a>
                    )}
                  </div>
                </>
              ) : null}
            </div>

            {/* Footer */}
            <div
              style={{
                padding: "12px 16px calc(env(safe-area-inset-bottom, 0px) + 14px)",
                borderTop: "1px solid rgba(248,255,251,0.09)",
                background: "rgba(7,22,18,0.96)",
                display: "flex",
                gap: 8,
                flexShrink: 0,
              }}
            >
              {filter !== "week" && (
                <button
                  type="button"
                  disabled={loading || selectedIdx === 0}
                  onClick={() => setSelectedIdx((i) => Math.max(0, i - 1))}
                  aria-label={es ? "Receta anterior" : "Previous recipe"}
                  style={{ ...iconCircleBtn, width: 46, height: 46, opacity: selectedIdx === 0 ? 0.35 : 1 }}
                >
                  <ChevronLeft size={20} />
                </button>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={handleAnother}
                style={{ ...primaryBtnStyle, flex: 1, justifyContent: "center" }}
              >
                <RefreshCw size={16} />
                {filter === "week" ? (es ? "Explorar recetas" : "Explore recipes") : (es ? "Otra receta" : "Another recipe")}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const iconCircleBtn: React.CSSProperties = {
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
  flexShrink: 0,
};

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
  padding: "9px 6px",
  borderRadius: 14,
  background: "rgba(255,255,255,0.04)",
  border: "1px solid rgba(248,255,251,0.08)",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 2,
};

const metaValueStyle: React.CSSProperties = { fontSize: 13, fontWeight: 750, color: "#f8fffb" };
const metaLabelStyle: React.CSSProperties = { fontSize: 10.5, color: "#8ab9a8" };

const sectionCardStyle: React.CSSProperties = {
  padding: 13,
  borderRadius: 18,
  background: "rgba(255,255,255,0.035)",
  border: "1px solid rgba(248,255,251,0.08)",
  marginBottom: 10,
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
