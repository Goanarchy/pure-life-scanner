"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Sparkles,
  X,
  Volume2,
  VolumeX,
  EyeOff,
  ChevronRight,
  Award,
  Flame,
  Minus,
  Star,
  ChefHat,
  Lightbulb,
} from "lucide-react";
import { LumiAvatar } from "./LumiAvatar";
import {
  BADGE_META,
  applyLumiEvent,
  getLevelInfo,
  loadLumiPrefs,
  loadLumiProgress,
  resolveLumiMood,
  saveLumiPrefs,
  saveLumiProgress,
  type LumiBadgeId,
  type LumiMode,
  type LumiMood,
  type LumiPrefs,
  type LumiProgress,
} from "@/lib/lumi/state";
import { NUTRITION_TIPS, buildLumiQuestions, type LumiAction, type LumiQAItem } from "@/lib/lumi/qaEngine";
import type { ProfileRuleFlags, ScanResult } from "@/lib/contracts/schemas";
import type { NavKey } from "@/components/BottomNav";
import type { BasketItem } from "@/components/Supermarket";
import type { HistoryRecord } from "@/lib/client/history";
import { usePrefs } from "@/components/providers";

interface LumiCompanionProps {
  nav: NavKey;
  result: ScanResult | null;
  needPhoto: boolean;
  needPhotoAngle: string | null;
  scanning: boolean;
  barcodeLoading: boolean;
  cameraOpen: boolean;
  modalOpen: boolean;
  online: boolean;
  basket: BasketItem[];
  history: HistoryRecord[];
  profileFlags: ProfileRuleFlags | null;
  onAction: (action: LumiAction) => void;
  progressOverride?: LumiProgress;
  onProgressChange?: (next: LumiProgress) => void;
}

const ORB_SIZE = 58;
const AUTO_BUBBLE_GLOBAL_COOLDOWN_MS = 90_000;
const AUTO_BUBBLE_KEY_COOLDOWN_MS = 10 * 60_000;
const IDLE_SLEEP_MS = 60_000;

export function LumiCompanion({
  nav,
  result,
  needPhoto,
  needPhotoAngle,
  scanning,
  barcodeLoading,
  cameraOpen,
  modalOpen,
  online,
  basket,
  history,
  profileFlags,
  onAction,
  progressOverride,
  onProgressChange,
}: LumiCompanionProps) {
  const { lang } = usePrefs();
  const es = lang === "es";

  const [prefs, setPrefs] = useState<LumiPrefs>(() => loadLumiPrefs());
  const [internalProgress, setInternalProgress] = useState<LumiProgress>(() => loadLumiProgress());
  const progress = progressOverride ?? internalProgress;

  const [open, setOpen] = useState(false);
  const [activeQA, setActiveQA] = useState<LumiQAItem | null>(null);
  const [tipIdx, setTipIdx] = useState(0);
  const [quickMenu, setQuickMenu] = useState(false);
  const [bubble, setBubble] = useState<string | null>(null);
  const [idleSleep, setIdleSleep] = useState(false);
  const [overrideMood, setOverrideMood] = useState<LumiMood | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [spinCount, setSpinCount] = useState(0);
  const [viewport, setViewport] = useState({ w: 400, h: 800 });
  const [reducedMotion, setReducedMotion] = useState(false);

  const eyeGroupRef = useRef<SVGGElement | null>(null);
  const lastBubbleAtRef = useRef(0);
  const bubbleKeysRef = useRef<Map<string, number>>(new Map());
  const bubbleTimerRef = useRef<number | null>(null);
  const sleepTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const dragStartRef = useRef<{ px: number; py: number; ox: number; oy: number; t: number; moved: boolean } | null>(null);
  const tapHistoryRef = useRef<number[]>([]);

  // Sincroniza prefs cuando cambian desde ProfilePanel u otra pestaña
  useEffect(() => {
    const sync = () => setPrefs(loadLumiPrefs());
    window.addEventListener("pls-lumi-prefs", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("pls-lumi-prefs", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    const updateSize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    updateSize();
    window.addEventListener("resize", updateSize);
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (mq) {
      setReducedMotion(mq.matches);
      const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
      mq.addEventListener("change", onChange);
      return () => {
        window.removeEventListener("resize", updateSize);
        mq.removeEventListener("change", onChange);
      };
    }
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  // Temporizador de sueño tras 60 s sin interacción
  useEffect(() => {
    const resetIdle = () => {
      setIdleSleep(false);
      if (sleepTimerRef.current !== null) window.clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = window.setTimeout(() => setIdleSleep(true), IDLE_SLEEP_MS);
    };
    resetIdle();
    window.addEventListener("pointerdown", resetIdle, { passive: true });
    window.addEventListener("scroll", resetIdle, { passive: true });
    return () => {
      if (sleepTimerRef.current !== null) window.clearTimeout(sleepTimerRef.current);
      window.removeEventListener("pointerdown", resetIdle);
      window.removeEventListener("scroll", resetIdle);
    };
  }, [nav, result]);

  // Eye-tracking suave sin re-renders de React (directo sobre SVG ref via rAF)
  useEffect(() => {
    if (reducedMotion || cameraOpen || prefs.mode === "hidden") return;
    let rafId = 0;
    const onMove = (e: PointerEvent) => {
      if (rafId || !eyeGroupRef.current) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const g = eyeGroupRef.current;
        if (!g) return;
        const restX = prefs.side === "left" ? 14 + ORB_SIZE / 2 : viewport.w - 14 - ORB_SIZE / 2;
        const restY = viewport.h * prefs.yRatio;
        const dx = Math.max(-1, Math.min(1, (e.clientX - restX) / 220));
        const dy = Math.max(-1, Math.min(1, (e.clientY - restY) / 220));
        g.setAttribute("transform", `translate(${(dx * 3.2).toFixed(2)}, ${(dy * 2.0).toFixed(2)})`);
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [prefs.side, prefs.yRatio, prefs.mode, cameraOpen, reducedMotion, viewport.w, viewport.h]);

  const moodInfo = useMemo(
    () =>
      resolveLumiMood({
        nav,
        result,
        needPhoto,
        scanning,
        barcodeLoading,
        online,
        basket,
        profileFlags,
        idleSleep,
        lang,
      }),
    [nav, result, needPhoto, scanning, barcodeLoading, online, basket, profileFlags, idleSleep, lang],
  );

  const effectiveMood: LumiMood = overrideMood ?? (open ? "happy" : moodInfo.mood);

  // Micro-burbujas automáticas con enfriamiento anti-molestia
  useEffect(() => {
    if (
      prefs.mode !== "active" ||
      prefs.snoozed ||
      open ||
      cameraOpen ||
      scanning ||
      !moodInfo.autoBubble ||
      !moodInfo.bubbleKey
    ) {
      return;
    }
    const now = Date.now();
    const lastKey = bubbleKeysRef.current.get(moodInfo.bubbleKey) ?? 0;
    const isCritical = moodInfo.mood === "profile_guard";
    if (!isCritical && now - lastBubbleAtRef.current < AUTO_BUBBLE_GLOBAL_COOLDOWN_MS) return;
    if (!isCritical && now - lastKey < AUTO_BUBBLE_KEY_COOLDOWN_MS) return;

    lastBubbleAtRef.current = now;
    bubbleKeysRef.current.set(moodInfo.bubbleKey, now);
    setBubble(moodInfo.autoBubble);
    if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => setBubble(null), 6000);
  }, [moodInfo.autoBubble, moodInfo.bubbleKey, moodInfo.mood, prefs.mode, prefs.snoozed, open, cameraOpen, scanning]);

  useEffect(() => () => {
    if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
    if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
  }, []);

  const updatePrefs = useCallback((patch: Partial<LumiPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveLumiPrefs(next);
      window.dispatchEvent(new Event("pls-lumi-prefs"));
      return next;
    });
  }, []);

  const setMode = (mode: LumiMode) => {
    updatePrefs({ mode, snoozed: false });
    setQuickMenu(false);
    if (mode === "hidden") setOpen(false);
  };

  const recordExploration = useCallback(
    (category: string) => {
      const ev = category === "radar"
        ? ({ kind: "radar_check" } as const)
        : ({ kind: "label_explore", category } as const);
      const { progress: next } = applyLumiEvent(progress, ev);
      saveLumiProgress(next);
      if (onProgressChange) onProgressChange(next);
      else setInternalProgress(next);
    },
    [progress, onProgressChange],
  );

  const questions = useMemo(
    () =>
      buildLumiQuestions({
        nav,
        result,
        needPhotoAngle,
        basket,
        history,
        profileFlags,
        lang,
      }),
    [nav, result, needPhotoAngle, basket, history, profileFlags, lang],
  );

  // Al cambiar de pantalla o producto reiniciamos la respuesta abierta
  useEffect(() => {
    setActiveQA(null);
  }, [nav, result]);

  const minY = 78;
  const maxY = Math.max(minY + 40, viewport.h - 172);
  const restX = prefs.side === "left" ? 12 : viewport.w - 12 - ORB_SIZE;
  const restY = Math.min(maxY, Math.max(minY, viewport.h * prefs.yRatio));

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = { px: e.clientX, py: e.clientY, ox: restX, oy: restY, t: Date.now(), moved: false };
    if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      if (dragStartRef.current && !dragStartRef.current.moved) {
        setQuickMenu(true);
        navigator.vibrate?.(20);
      }
    }, 480);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.px;
    const dy = e.clientY - start.py;
    if (Math.hypot(dx, dy) > 8) {
      start.moved = true;
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      setDragging(true);
      setQuickMenu(false);
      setBubble(null);
      const nx = Math.max(4, Math.min(viewport.w - ORB_SIZE - 4, start.ox + dx));
      const ny = Math.max(minY, Math.min(maxY, start.oy + dy));
      setDragPos({ x: nx, y: ny });
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    const start = dragStartRef.current;
    dragStartRef.current = null;
    setDragging(false);

    if (!start) return;
    if (start.moved && dragPos) {
      const snappedSide: "left" | "right" = dragPos.x + ORB_SIZE / 2 < viewport.w / 2 ? "left" : "right";
      const ratio = Math.min(0.86, Math.max(0.16, dragPos.y / Math.max(1, viewport.h)));
      updatePrefs({ side: snappedSide, yRatio: ratio });
      setDragPos(null);
      return;
    }

    const elapsed = Date.now() - start.t;
    if (elapsed >= 480) return; // handled by long-press

    const now = Date.now();
    tapHistoryRef.current = [...tapHistoryRef.current.filter((t) => now - t < 1600), now];
    if (tapHistoryRef.current.length >= 5) {
      // 5 toques rápidos -> Easter egg sonrojado
      tapHistoryRef.current = [];
      setOverrideMood("blush");
      setBubble(es ? "¿Probando mis reflejos o necesitas ayuda?" : "Testing my reflexes or need help?");
      window.setTimeout(() => setOverrideMood(null), 2600);
      return;
    }
    if (tapHistoryRef.current.length === 2 && e.detail === 2) {
      setSpinCount((c) => c + 1);
      navigator.vibrate?.(18);
      return;
    }

    setBubble(null);
    setQuickMenu(false);
    setOpen(true);
    setIdleSleep(false);
  };

  if (prefs.mode === "hidden" || cameraOpen || scanning || modalOpen) return null;

  const levelInfo = getLevelInfo(progress.xp);
  const posX = dragPos ? dragPos.x : restX;
  const posY = dragPos ? dragPos.y : restY;
  const isLeft = prefs.side === "left";

  return (
    <>
      {/* Pestaña minimizada al borde */}
      {prefs.snoozed ? (
        <button
          type="button"
          onClick={() => updatePrefs({ snoozed: false })}
          aria-label={es ? "Mostrar a Lumi" : "Show Lumi"}
          style={{
            position: "fixed",
            top: posY,
            [isLeft ? "left" : "right"]: 0,
            zIndex: 65,
            width: 24,
            height: 46,
            borderRadius: isLeft ? "0 14px 14px 0" : "14px 0 0 14px",
            background: "linear-gradient(135deg, #5eff94, #1e8f59)",
            border: "1px solid rgba(255,255,255,0.28)",
            boxShadow: "0 6px 18px rgba(0,0,0,0.4)",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 0,
          }}
        >
          <Sparkles size={13} color="#05230f" />
        </button>
      ) : (
        <motion.div
          animate={{ x: posX, y: posY }}
          transition={dragging || reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 30 }}
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            zIndex: 65,
            width: ORB_SIZE,
            height: ORB_SIZE,
            contain: "layout style",
            pointerEvents: "auto",
          }}
        >
          {/* Micro-burbuja contextual */}
          <AnimatePresence>
            {bubble && !open && !quickMenu && (
              <motion.button
                type="button"
                initial={{ opacity: 0, y: 6, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.96 }}
                onClick={() => {
                  setBubble(null);
                  setOpen(true);
                }}
                style={{
                  position: "absolute",
                  bottom: ORB_SIZE + 8,
                  [isLeft ? "left" : "right"]: 0,
                  maxWidth: 210,
                  padding: "8px 12px",
                  borderRadius: 14,
                  background: "rgba(10,31,26,0.96)",
                  border:
                    effectiveMood === "profile_guard"
                      ? "1px solid #ff5e6b"
                      : effectiveMood === "cautious"
                        ? "1px solid #ffbf3d"
                        : "1px solid rgba(94,255,148,0.45)",
                  color: "#f8fffb",
                  fontSize: 12,
                  lineHeight: 1.4,
                  fontWeight: 600,
                  textAlign: "left",
                  boxShadow: "0 12px 26px rgba(0,0,0,0.45)",
                  cursor: "pointer",
                  whiteSpace: "normal",
                }}
              >
                {bubble}
              </motion.button>
            )}
          </AnimatePresence>

          {/* Menú rápido de pulsación larga */}
          <AnimatePresence>
            {quickMenu && (
              <motion.div
                initial={{ opacity: 0, scale: 0.92, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.92 }}
                style={{
                  position: "absolute",
                  bottom: ORB_SIZE + 8,
                  [isLeft ? "left" : "right"]: 0,
                  minWidth: 164,
                  padding: 6,
                  borderRadius: 16,
                  background: "rgba(10,31,26,0.97)",
                  border: "1px solid rgba(248,255,251,0.16)",
                  boxShadow: "0 16px 36px rgba(0,0,0,0.55)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 2,
                }}
              >
                <button
                  type="button"
                  onClick={() => setMode(prefs.mode === "quiet" ? "active" : "quiet")}
                  style={menuBtnStyle}
                >
                  {prefs.mode === "quiet" ? <Volume2 size={14} /> : <VolumeX size={14} />}
                  {prefs.mode === "quiet"
                    ? es ? "Activar avisos" : "Enable tips"
                    : es ? "Modo silencioso" : "Quiet mode"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updatePrefs({ snoozed: true });
                    setQuickMenu(false);
                  }}
                  style={menuBtnStyle}
                >
                  <Minus size={14} />
                  {es ? "Minimizar al borde" : "Tuck to edge"}
                </button>
                <button type="button" onClick={() => setMode("hidden")} style={{ ...menuBtnStyle, color: "#ff8c95" }}>
                  <EyeOff size={14} />
                  {es ? "Ocultar a Lumi" : "Hide Lumi"}
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Botón orb interactivo y arrastrable */}
          <motion.button
            type="button"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            animate={{ rotate: spinCount * 360 }}
            transition={{ type: "spring", stiffness: 200, damping: 16 }}
            aria-label={es ? "Abrir asistente Lumi" : "Open Lumi assistant"}
            aria-expanded={open}
            style={{
              width: ORB_SIZE,
              height: ORB_SIZE,
              padding: 0,
              border: "none",
              background: "transparent",
              cursor: dragging ? "grabbing" : "grab",
              touchAction: "none",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
              userSelect: "none",
            }}
          >
            <LumiAvatar mood={effectiveMood} size={56} reducedMotion={reducedMotion} eyeGroupRef={eyeGroupRef} />
            {effectiveMood === "profile_guard" && (
              <span
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: 2,
                  right: 2,
                  width: 12,
                  height: 12,
                  borderRadius: 9999,
                  background: "#ff4757",
                  border: "2px solid #0a1f1a",
                }}
              />
            )}
          </motion.button>
        </motion.div>
      )}

      {/* Drawer interactivo completo de Lumi */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 98,
              background: "rgba(4,16,13,0.68)",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center",
            }}
          >
            <motion.div
              initial={{ y: 48, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 48, opacity: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="Lumi"
              style={{
                width: "100%",
                maxWidth: 520,
                maxHeight: "84dvh",
                overflowY: "auto",
                borderRadius: "28px 28px 0 0",
                background: "linear-gradient(180deg, #102b24 0%, #091a16 100%)",
                border: "1px solid rgba(94,255,148,0.22)",
                borderBottom: "none",
                padding: "16px 18px calc(env(safe-area-inset-bottom, 0px) + 22px)",
                boxShadow: "0 -18px 48px rgba(0,0,0,0.65)",
              }}
            >
              {/* Encabezado con arte oficial + estado */}
              <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 14 }}>
                <div
                  style={{
                    width: 66,
                    height: 66,
                    borderRadius: 20,
                    overflow: "hidden",
                    border: "1.5px solid rgba(94,255,148,0.45)",
                    flexShrink: 0,
                    background: "#0a1f1a",
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/mascot/lumi_hero.jpg" alt="Lumi" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="pls-display" style={{ fontSize: 20, fontWeight: 800, color: "#f8fffb" }}>Lumi</span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: "#5eff94",
                        padding: "2px 8px",
                        borderRadius: 9999,
                        background: "rgba(94,255,148,0.14)",
                        border: "1px solid rgba(94,255,148,0.3)",
                      }}
                    >
                      Nv. {levelInfo.level} · {levelInfo.name[lang]}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: "#9fd8c2", marginTop: 3 }}>
                    {es ? "Tu guía de etiquetas y alimentación consciente" : "Your label & smart-food companion"}
                  </div>
                  {/* Barra XP */}
                  <div style={{ marginTop: 7, height: 6, borderRadius: 9999, background: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
                    <div style={{ width: `${levelInfo.pct}%`, height: "100%", background: "linear-gradient(90deg, #3dd6ff, #5eff94)" }} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={es ? "Cerrar" : "Close"}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9999,
                    border: "1px solid rgba(248,255,251,0.16)",
                    background: "rgba(255,255,255,0.05)",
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

              {/* Estadísticas ligeras: estrellas, nivel/XP y racha */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6, marginBottom: 12 }}>
                <div style={statBoxStyle}>
                  <span style={{ fontSize: 15, fontWeight: 800, color: "#ffdf6b", display: "inline-flex", alignItems: "center", gap: 3 }}>
                    <Star size={13} fill="#ffdf6b" /> {progress.stars ?? 0}
                  </span>
                  <span style={statLabelStyle}>{es ? "Estrellas" : "Stars"}</span>
                </div>
                <div style={statBoxStyle}>
                  <span style={{ fontSize: 15, fontWeight: 800, color: "#5eff94" }}>{progress.xp}</span>
                  <span style={statLabelStyle}>XP</span>
                </div>
                <div style={statBoxStyle}>
                  <span style={{ fontSize: 15, fontWeight: 800, color: "#ffbf3d", display: "inline-flex", alignItems: "center", gap: 3 }}>
                    <Flame size={13} /> {progress.streakDays}
                  </span>
                  <span style={statLabelStyle}>{es ? "Racha" : "Streak"}</span>
                </div>
                <div style={statBoxStyle}>
                  <span style={{ fontSize: 15, fontWeight: 800, color: "#3dd6ff", display: "inline-flex", alignItems: "center", gap: 3 }}>
                    <Award size={13} /> {progress.unlockedBadges.length}/6
                  </span>
                  <span style={statLabelStyle}>{es ? "Insignias" : "Badges"}</span>
                </div>
              </div>

              {/* Atajos simples: Recetas del carrito + Consejo de nutrición */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 14 }}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onAction({ kind: "open_recipes", label: es ? "Recetas" : "Recipes" });
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "10px 10px",
                    borderRadius: 14,
                    border: "1px solid rgba(94,255,148,0.4)",
                    background: "rgba(94,255,148,0.14)",
                    color: "#5eff94",
                    fontSize: 12.5,
                    fontWeight: 750,
                    cursor: "pointer",
                  }}
                >
                  <ChefHat size={15} /> {es ? "Recetas" : "Recipes"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tip = NUTRITION_TIPS[tipIdx % NUTRITION_TIPS.length];
                    setTipIdx((i) => i + 1);
                    setActiveQA({
                      id: `tip-${tipIdx}`,
                      question: es ? "Consejo de nutrición" : "Nutrition tip",
                      answer: tip[lang],
                    });
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "10px 10px",
                    borderRadius: 14,
                    border: "1px solid rgba(61,214,255,0.38)",
                    background: "rgba(61,214,255,0.12)",
                    color: "#5ef2ff",
                    fontSize: 12.5,
                    fontWeight: 750,
                    cursor: "pointer",
                  }}
                >
                  <Lightbulb size={15} /> {es ? "Tip nutrición" : "Nutrition tip"}
                </button>
              </div>

              {/* Respuesta activa */}
              {activeQA && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  style={{
                    padding: 14,
                    borderRadius: 16,
                    background: "rgba(94,255,148,0.09)",
                    border: "1px solid rgba(94,255,148,0.3)",
                    marginBottom: 14,
                  }}
                  aria-live="polite"
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#5eff94", marginBottom: 5 }}>
                    {activeQA.question}
                  </div>
                  <p style={{ fontSize: 13.5, lineHeight: 1.55, color: "#f8fffb", margin: 0 }}>
                    {activeQA.answer}
                  </p>
                  {activeQA.action && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onAction(activeQA.action!);
                      }}
                      style={{
                        marginTop: 10,
                        padding: "7px 14px",
                        borderRadius: 9999,
                        border: "none",
                        background: "#5eff94",
                        color: "#05230f",
                        fontSize: 12.5,
                        fontWeight: 750,
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      {activeQA.action.label} <ChevronRight size={14} />
                    </button>
                  )}
                </motion.div>
              )}

              {/* Preguntas rápidas contextuales */}
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#8ab9a8", marginBottom: 8 }}>
                {es ? "¿En qué te ayudo ahora?" : "How can I help right now?"}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
                {questions.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setActiveQA(q);
                      if (q.category) recordExploration(q.category);
                    }}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      padding: "11px 14px",
                      borderRadius: 14,
                      border: activeQA?.id === q.id ? "1px solid #5eff94" : "1px solid rgba(248,255,251,0.12)",
                      background: activeQA?.id === q.id ? "rgba(94,255,148,0.14)" : "rgba(255,255,255,0.04)",
                      color: "#f8fffb",
                      fontSize: 13.5,
                      fontWeight: 650,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span>{q.question}</span>
                    <ChevronRight size={15} color="#5eff94" />
                  </button>
                ))}
              </div>

              {/* Insignias desbloqueables */}
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#8ab9a8", marginBottom: 8 }}>
                {es ? "Insignias de explorador" : "Explorer badges"}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 16 }}>
                {(Object.keys(BADGE_META) as LumiBadgeId[]).map((bid) => {
                  const unlocked = progress.unlockedBadges.includes(bid);
                  const meta = BADGE_META[bid];
                  return (
                    <div
                      key={bid}
                      style={{
                        padding: "8px 10px",
                        borderRadius: 12,
                        border: unlocked ? "1px solid rgba(94,255,148,0.38)" : "1px solid rgba(248,255,251,0.08)",
                        background: unlocked ? "rgba(94,255,148,0.1)" : "rgba(255,255,255,0.025)",
                        opacity: unlocked ? 1 : 0.55,
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 700, color: unlocked ? "#5eff94" : "#c4e4d8" }}>
                        {unlocked ? "✦ " : "○ "}{meta.title[lang]}
                      </div>
                      <div style={{ fontSize: 10.5, color: "#8ab9a8", marginTop: 2 }}>{meta.desc[lang]}</div>
                    </div>
                  );
                })}
              </div>

              {/* Control de modo */}
              <div style={{ display: "flex", gap: 6 }}>
                {(
                  [
                    ["active", es ? "Activo" : "Active"],
                    ["quiet", es ? "Silencioso" : "Quiet"],
                    ["hidden", es ? "Ocultar" : "Hide"],
                  ] as [LumiMode, string][]
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    style={{
                      flex: 1,
                      padding: "8px 10px",
                      borderRadius: 10,
                      border: prefs.mode === m ? "1px solid #5eff94" : "1px solid rgba(248,255,251,0.12)",
                      background: prefs.mode === m ? "rgba(94,255,148,0.15)" : "transparent",
                      color: prefs.mode === m ? "#5eff94" : "#8ab9a8",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

const menuBtnStyle: React.CSSProperties = {
  width: "100%",
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: "8px 10px",
  borderRadius: 10,
  border: "none",
  background: "transparent",
  color: "#f8fffb",
  fontSize: 12.5,
  fontWeight: 650,
  cursor: "pointer",
  textAlign: "left",
};

const statBoxStyle: React.CSSProperties = {
  padding: "9px 6px",
  borderRadius: 12,
  background: "rgba(255,255,255,0.04)",
  border: "1px solid rgba(248,255,251,0.08)",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 2,
};

const statLabelStyle: React.CSSProperties = {
  fontSize: 10.5,
  color: "#8ab9a8",
  fontWeight: 600,
};

export default LumiCompanion;
