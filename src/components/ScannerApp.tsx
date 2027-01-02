"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { DesignTokens } from "@/components/DesignTokens";
import { IntroSplash } from "@/components/IntroSplash";
import { BottomNav, type NavKey } from "@/components/BottomNav";
import { LumiCompanion } from "@/components/lumi/LumiCompanion";
import { CelebrationToast, type LumiCelebration } from "@/components/lumi/CelebrationToast";
import { RecipeStudioModal } from "@/components/lumi/RecipeStudioModal";
import { TodayMealBanner } from "@/components/lumi/TodayMealBanner";
import { playCelebrationBell } from "@/lib/lumi/sound";
import {
  dismissTodayBanner,
  getTodaysMeals,
  isTodayBannerDismissed,
  loadMealPlan,
  maybeNotifyTodayMeal,
  type PlannedMeal,
} from "@/lib/recipes/mealPlan";
import type { RecipeProfile } from "@/lib/recipes/engine";
import {
  applyLumiEvent,
  computeSwapImprovement,
  loadLumiPrefs,
  loadLumiProgress,
  productProgressKey,
  saveLumiProgress,
  type LumiProgress,
} from "@/lib/lumi/state";
import type { LumiAction } from "@/lib/lumi/qaEngine";
import { CartView } from "@/components/CartView";
import { HistoryView } from "@/components/HistoryView";
import { ProfilePanel } from "@/components/ProfilePanel";
import { loadBasket, saveBasket, basketItemFromResult, recordTripToday, type BasketItem } from "@/components/Supermarket";
import { CameraView } from "@/components/CameraView";
import { ErrorDialog } from "@/components/ErrorDialog";
import { Header } from "@/components/Header";
import { HomeView } from "@/components/HomeView";
import { ResultView } from "@/components/ResultView";
import { ScanOverlay, type ScanState, type StageMap } from "@/components/ScanOverlay";
import { Sheet } from "@/components/Sheet";
import { SheetContents, sheetHeader } from "@/components/SheetContents";
import { usePrefs } from "@/components/providers";
import type { SheetState } from "@/components/resultTypes";
import type { ProfileRuleFlags, RequestedAngle, ScanResult } from "@/lib/contracts/schemas";
import type {
  ErrorEvent,
  HealthResponse,
  PartialRadarEvent,
  RequestPhotoEvent,
  ResultEnvelope,
  ScanRequest,
} from "@/lib/contracts/stream";
import { prepareImage, type PreparedImage } from "@/lib/client/image";
import { streamScan } from "@/lib/client/scanClient";
import {
  clearHistory,
  deleteHistory,
  findDuplicateHistory,
  getProfile,
  listHistory,
  mergeHistoryRecord,
  newHistoryId,
  profileToRuleFlags,
  saveHistory,
  type HistoryRecord,
} from "@/lib/client/history";
import { normalizeProductText, sameGtin } from "@/lib/shared/gtin";
import { isMobileLike, useOnline } from "@/lib/client/hooks";
import { hasAnyNutrient, resultTitle } from "@/lib/client/nutritionView";
import type { DictKey } from "@/lib/i18n/dictionary";

const MAX_PHOTOS = 4;

type CameraMode = "new" | "append";

type LastAction =
  | { kind: "live"; photos: PreparedImage[]; barcode: string | null; adding: boolean }
  | { kind: "demo"; demoId: string };

function deriveNeedPhoto(prev: RequestPhotoEvent | null, es: ScanResult): RequestPhotoEvent | null {
  if (es.deterministic_verdict.score_0_to_100 !== null) return null;
  if (prev) return prev;
  const blocking: RequestPhotoEvent["blocking"] = [];
  const na = es.nutrition_analysis;
  const hasNutrition =
    na.basis_unit !== "unknown" &&
    (hasAnyNutrient(na.per_serving) || hasAnyNutrient(na.per_100_units) || hasAnyNutrient(na.per_container));
  if (!hasNutrition) blocking.push("nutrition");
  if (es.ingredients_audit.length === 0) blocking.push("ingredients");
  if (!es.product_identity.brand && !es.product_identity.name) blocking.push("identity");
  return {
    angle: es.scan_quality.requested_angle ?? "front_of_pack",
    reason: es.scan_quality.additional_photo_reason,
    blocking,
  };
}

export default function ScannerApp() {
  const { t, lang } = usePrefs();
  const online = useOnline();

  /* Navigation */
  const [nav, setNav] = useState<NavKey>("home");

  /* Base state */
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [envelope, setEnvelope] = useState<ResultEnvelope | null>(null);
  const [needPhoto, setNeedPhoto] = useState<RequestPhotoEvent | null>(null);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [error, setError] = useState<ErrorEvent | null>(null);
  const [notice, setNotice] = useState<DictKey | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);

  /* Profile v2.0 (unified IndexedDB) */
  const [profileFlags, setProfileFlags] = useState<ProfileRuleFlags | null>(null);
  const [lumiProgress, setLumiProgress] = useState<LumiProgress>(() => loadLumiProgress());
  const [celebration, setCelebration] = useState<LumiCelebration | null>(null);
  const [recipesOpen, setRecipesOpen] = useState(false);
  const [initialRecipe, setInitialRecipe] = useState<RecipeProfile | null>(null);
  const [todayMeal, setTodayMeal] = useState<PlannedMeal | null>(null);
  const celebrationTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const syncToday = () => {
      const list = loadMealPlan();
      const todays = getTodaysMeals(list);
      if (todays.length > 0 && !isTodayBannerDismissed()) {
        setTodayMeal(todays[0]);
        void maybeNotifyTodayMeal(todays[0], lang);
      } else {
        setTodayMeal(null);
      }
    };
    syncToday();
    window.addEventListener("pls-mealplan", syncToday);
    return () => window.removeEventListener("pls-mealplan", syncToday);
  }, [lang]);

  const showCelebration = useCallback((next: Omit<LumiCelebration, "id">) => {
    setCelebration({ ...next, id: Date.now() });
    if (celebrationTimerRef.current !== null) window.clearTimeout(celebrationTimerRef.current);
    celebrationTimerRef.current = window.setTimeout(() => setCelebration(null), next.kind === "swap" ? 6500 : 4800);
  }, []);

  const bumpLumi = useCallback(
    (event: Parameters<typeof applyLumiEvent>[1]) => {
      let awarded = 0;
      setLumiProgress((prev) => {
        const { progress: next, starsAwarded } = applyLumiEvent(prev, event);
        awarded = starsAwarded;
        saveLumiProgress(next);
        return next;
      });
      return awarded;
    },
    [],
  );

  /* Scanning & Barcode */
  const [scanning, setScanning] = useState<ScanState | null>(null);
  const [stages, setStages] = useState<StageMap>({});
  const [partials, setPartials] = useState<PartialRadarEvent[]>([]);
  const [barcodeLoading, setBarcodeLoading] = useState(false);

  /* Camera */
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraGuided, setCameraGuided] = useState<RequestedAngle | null>(null);

  /* Supermarket Cart */
  const [basket, setBasket] = useState<BasketItem[]>([]);
  const [replaceTarget, setReplaceTarget] = useState<BasketItem | null>(null);
  const [cartScanActive, setCartScanActive] = useState(false);
  const [fromCart, setFromCart] = useState(false);
  const replaceTargetRef = useRef<string | null>(null);
  const cartScanActiveRef = useRef(false);

  useEffect(() => {
    setBasket(loadBasket());
  }, []);

  /* Refs */
  const photosRef = useRef<PreparedImage[]>([]);
  const barcodeRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);
  const scanningRef = useRef<ScanState | null>(null);
  const preparingRef = useRef(false);
  const [preparing, setPreparing] = useState(false);
  const cameraOpenRef = useRef(false);
  const cameraModeRef = useRef<CameraMode>("new");
  const envelopeRef = useRef<ResultEnvelope | null>(null);
  const autoCameraTriedRef = useRef(false);
  const lastActionRef = useRef<LastAction | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const lastSheetRef = useRef<SheetState | null>(null);

  scanningRef.current = scanning;
  cameraOpenRef.current = cameraOpen;
  envelopeRef.current = envelope;

  function showToast(msg: string) {
    setToastText(msg);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setToastText(null), 3200);
  }

  function showNotice(key: DictKey) {
    setNotice(key);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 4000);
  }

  const scanWatchdogRef = useRef<number | null>(null);
  function clearScanWatchdog() {
    if (scanWatchdogRef.current !== null) {
      window.clearTimeout(scanWatchdogRef.current);
      scanWatchdogRef.current = null;
    }
  }

  function setScanningState(next: ScanState | null) {
    scanningRef.current = next;
    setScanning(next);
    clearScanWatchdog();
    if (next) {
      scanWatchdogRef.current = window.setTimeout(() => {
        if (!scanningRef.current) return;
        abortRef.current?.abort();
        scanningRef.current = null;
        setScanning(null);
        setError({
          code: "SCAN_TIMEOUT",
          detail: lang === "es" ? "El escaneo tardó demasiado. Inténtalo otra vez." : "Scan timed out. Please try again.",
          retryable: true,
        });
      }, 75000);
    }
  }

  useEffect(() => clearScanWatchdog, []);

  function resetPhotos() {
    for (const p of photosRef.current) {
      try { URL.revokeObjectURL(p.previewUrl); } catch { /* ignore */ }
    }
    photosRef.current = [];
    barcodeRef.current = null;
  }

  /* Cart helpers */
  const lastRecordIdRef = useRef<string | null>(null);

  function isSameBasketProduct(b: BasketItem, e: ResultEnvelope): boolean {
    const newBarcode = e.result.es.product_identity.barcode;
    if (b.barcode && newBarcode) return sameGtin(b.barcode, newBarcode);
    return normalizeProductText(b.title) === normalizeProductText(resultTitle(e.result[lang]));
  }

  function addEnvelopeToBasket(
    e: ResultEnvelope,
    thumb: string | null,
    explicitRecordId?: string,
    opts?: { returnToCart?: boolean },
  ) {
    const item = basketItemFromResult(
      e.result[lang],
      thumb,
      explicitRecordId ?? lastRecordIdRef.current ?? undefined,
    );
    const target = replaceTargetRef.current;
    replaceTargetRef.current = null;
    setReplaceTarget(null);

    const oldTarget = target ? basket.find((x) => x.id === target) : undefined;
    const dupIdx = !oldTarget ? basket.findIndex((x) => isSameBasketProduct(x, e)) : -1;
    const updatedExisting = dupIdx >= 0;

    let next: BasketItem[];
    if (oldTarget) {
      next = basket.map((x) => (x.id === target ? item : x));
    } else if (dupIdx >= 0) {
      const old = basket[dupIdx];
      const merged: BasketItem = {
        ...item,
        id: old.id,
        thumb: item.thumb ?? old.thumb,
        imageUrl: item.imageUrl ?? old.imageUrl,
        brandLogoUrl: item.brandLogoUrl ?? old.brandLogoUrl,
        recordId: item.recordId ?? old.recordId,
      };
      next = basket.map((x, i) => (i === dupIdx ? merged : x));
    } else {
      next = [item, ...basket];
    }

    setBasket(next);
    saveBasket(next);
    recordTripToday(next);

    if (oldTarget) {
      const improvement = computeSwapImprovement(oldTarget, item);
      if (improvement) {
        bumpLumi({ kind: "healthy_swap", starsBonus: improvement.starsEarned });
        if (loadLumiPrefs().mode !== "hidden") {
          playCelebrationBell("bell");
        }
        const metrics: string[] = [`+${improvement.scoreDelta} pts`];
        if (improvement.sugarDelta !== null && improvement.sugarDelta < 0) {
          metrics.push(`${improvement.sugarDelta} g ${lang === "es" ? "azúcar" : "sugar"}`);
        }
        if (improvement.sodiumDelta !== null && improvement.sodiumDelta < 0) {
          metrics.push(`${improvement.sodiumDelta} mg ${lang === "es" ? "sodio" : "sodium"}`);
        }
        if (improvement.satFatDelta !== null && improvement.satFatDelta < 0) {
          metrics.push(`${improvement.satFatDelta} g ${lang === "es" ? "grasa sat." : "sat. fat"}`);
        }
        if (improvement.harmfulDelta < 0) {
          metrics.push(`${improvement.harmfulDelta} ${lang === "es" ? "aditivo(s)" : "additive(s)"}`);
        }
        showCelebration({
          kind: "swap",
          title: lang === "es" ? "¡Gran cambio!" : "Awesome swap!",
          subtitle:
            lang === "es"
              ? `Cambiaste ${improvement.oldTitle} por ${improvement.newTitle}.`
              : `Swapped ${improvement.oldTitle} for ${improvement.newTitle}.`,
          stars: improvement.starsEarned,
          metrics,
        });
      } else {
        showToast(lang === "es" ? "Producto reemplazado en el carrito" : "Item replaced in cart");
      }
      // Regresa directo al carrito tras un reemplazo para ver la mejora inmediata
      setEnvelope(null);
      setCartScanActive(false);
      cartScanActiveRef.current = false;
      setFromCart(false);
      setNav("cart");
      window.scrollTo({ top: 0 });
      return;
    }

    if (opts?.returnToCart) {
      setEnvelope(null);
      setCartScanActive(false);
      cartScanActiveRef.current = false;
      setFromCart(false);
      setNav("cart");
      window.scrollTo({ top: 0 });
    }

    showToast(
      updatedExisting
        ? (lang === "es" ? "Producto actualizado en el carrito" : "Updated item in cart")
        : (lang === "es" ? "Añadido al carrito" : "Added to cart"),
    );
  }

  function openBasketItem(item: BasketItem) {
    const match =
      (item.recordId ? history.find((h) => h.id === item.recordId) : undefined) ??
      (item.barcode ? history.find((h) => sameGtin(h.result.es.product_identity.barcode, item.barcode)) : undefined) ??
      history.find((h) => normalizeProductText(resultTitle(h.result[lang])) === normalizeProductText(item.title));
    if (match) {
      setFromCart(true);
      openRecord(match, true);
    } else if (item.barcode) {
      setFromCart(true);
      void lookupBarcode(item.barcode);
    }
  }

  function removeFromBasket(id: string) {
    setBasket((prev) => {
      const next = prev.filter((x) => x.id !== id);
      saveBasket(next);
      return next;
    });
  }

  function replaceInBasket(id: string) {
    const found = basket.find((x) => x.id === id) ?? null;
    replaceTargetRef.current = id;
    setReplaceTarget(found);
    cartScanActiveRef.current = true;
    setCartScanActive(true);
    openCameraFor(null, { keepCartContext: true });
  }

  function scanFromCart() {
    replaceTargetRef.current = null;
    setReplaceTarget(null);
    cartScanActiveRef.current = true;
    setCartScanActive(true);
    openCameraFor(null, { keepCartContext: true });
  }

  /* Health & Initial Data */
  const loadHealth = useCallback(async () => {
    setHealthError(false);
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (!res.ok) throw new Error(`health ${res.status}`);
      const data = (await res.json()) as HealthResponse;
      if (data && data.ok) setHealth(data);
      else setHealthError(true);
    } catch {
      setHealthError(true);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
    void listHistory().then(setHistory);
    void getProfile().then((p) => setProfileFlags(p ? profileToRuleFlags(p) : null));
  }, [loadHealth]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  /* History (con deduplicación por GTIN canónico / marca+nombre) */
  async function persist(env: ResultEnvelope, thumb: string | null): Promise<string> {
    const current = await listHistory();
    const dup = findDuplicateHistory(current, env);
    const rec: HistoryRecord = dup
      ? mergeHistoryRecord(dup, env, thumb)
      : {
          id: newHistoryId(),
          savedAt: Date.now(),
          thumb,
          result: env.result,
          meta: env.meta,
        };
    lastRecordIdRef.current = rec.id;
    await saveHistory(rec);
    setHistory(await listHistory());
    const scanScore = env.result.es.deterministic_verdict.score_0_to_100;
    const starsEarned = bumpLumi({
      kind: "scan",
      productKey: productProgressKey(env.result.es),
      isDemo: Boolean(env.meta.demo),
      score: scanScore,
    });
    if (!env.meta.demo && starsEarned > 0 && !replaceTargetRef.current && loadLumiPrefs().mode !== "hidden") {
      playCelebrationBell("star");
      showCelebration({
        kind: "good_scan",
        title: lang === "es" ? "¡Buena elección!" : "Great find!",
        subtitle:
          lang === "es"
            ? `${resultTitle(env.result[lang])} obtuvo ${scanScore}/100.`
            : `${resultTitle(env.result[lang])} scored ${scanScore}/100.`,
        stars: starsEarned,
        metrics: scanScore !== null ? [`${scanScore}/100`] : [],
      });
    }
    if (dup && !env.meta.demo) {
      showToast(lang === "es" ? "Producto actualizado en tu historial" : "Updated existing product in history");
    }
    return rec.id;
  }

  function openRecord(rec: HistoryRecord, keepFromCart = false) {
    cancelScan();
    resetPhotos();
    setEnvelope({ result: rec.result, meta: rec.meta });
    setNeedPhoto(null);
    setSheet(null);
    setError(null);
    if (!keepFromCart) setFromCart(false);
    setNav("home");
    window.scrollTo({ top: 0 });
  }

  async function removeRecord(id: string) {
    await deleteHistory(id);
    setHistory(await listHistory());
  }

  async function wipeHistory() {
    await clearHistory();
    setHistory([]);
  }

  /* Barcode-only fast lookup (zero Gemini tokens!) */
  async function lookupBarcode(barcode: string) {
    if (barcodeLoading || scanningRef.current) return;
    setBarcodeLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/barcode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          barcode,
          ...(profileFlags ? { profileFlags } : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError({
          code: data?.error ?? "BARCODE_LOOKUP_FAILED",
          detail: data?.detail ?? (lang === "es" ? "No se encontró el código de barras." : "Barcode not found."),
          retryable: false,
        });
        return;
      }
      const env = data as ResultEnvelope;
      resetPhotos();
      barcodeRef.current = barcode;
      setEnvelope(env);
      setNeedPhoto(deriveNeedPhoto(null, env.result.es));
      const recId = await persist(env, null);
      if (replaceTargetRef.current) {
        addEnvelopeToBasket(env, null, recId);
      } else {
        setNav("home");
      }
      window.scrollTo({ top: 0 });
    } catch {
      setError({
        code: "NETWORK",
        detail: lang === "es" ? "Sin conexión para consultar el código." : "Network error while looking up barcode.",
        retryable: false,
      });
    } finally {
      setBarcodeLoading(false);
    }
  }

  /* Scan */
  function cancelScan() {
    abortRef.current?.abort();
    abortRef.current = null;
    runIdRef.current += 1;
    setScanningState(null);
  }

  async function runLive(photos: PreparedImage[], barcode: string | null, adding: boolean) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const runId = ++runIdRef.current;

    const request: ScanRequest = {
      mode: "live",
      images: photos.map((p) => ({ base64: p.base64, mimeType: p.mimeType })),
      ...(barcode ? { barcodeHint: barcode } : {}),
      profileFlags: profileFlags ?? undefined,
    };
    lastActionRef.current = { kind: "live", photos, barcode, adding };

    setError(null);
    setSheet(null);
    if (!adding) setNeedPhoto(null);
    setStages({});
    setPartials([]);
    setScanningState({
      mode: "live",
      previewUrl: photos[photos.length - 1]?.previewUrl ?? null,
      count: photos.length,
      adding,
    });

    await streamScan(
      request,
      {
        onStage: (e) => {
          if (runIdRef.current !== runId) return;
          setStages((prev) => ({ ...prev, [e.id]: { status: e.status, detail: e.detail } }));
        },
        onRequestPhoto: (e) => {
          if (runIdRef.current !== runId) return;
          setNeedPhoto(e);
        },
        onPartial: (e) => {
          if (runIdRef.current !== runId) return;
          setPartials((prev) => [...prev, e]);
        },
        onResult: (e) => {
          if (runIdRef.current !== runId) return;
          setEnvelope(e);
          setNeedPhoto((prev) => deriveNeedPhoto(prev, e.result.es));
          setScanningState(null);
          const thumb = photos[0]?.thumb ?? null;
          void persist(e, thumb).then((recId) => {
            if (replaceTargetRef.current) {
              addEnvelopeToBasket(e, thumb, recId);
            } else {
              setNav("home");
            }
          });
        },
        onError: (e) => {
          if (runIdRef.current !== runId) return;
          setScanningState(null);
          // Fallback automático: si la IA de foto no está configurada en el servidor
          // pero el escáner leyó el código de barras, resuelve el producto al instante.
          if (e.code === "VISION_NOT_CONFIGURED" && barcode) {
            void lookupBarcode(barcode);
            return;
          }
          setError(e);
        },
      },
      controller.signal,
    );

    if (runIdRef.current === runId && abortRef.current === controller) {
      scanningRef.current = null;
      setScanning((cur) => (cur ? null : cur));
    }
  }

  async function runDemo(demoId: string) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const runId = ++runIdRef.current;

    lastActionRef.current = { kind: "demo", demoId };
    resetPhotos();
    setError(null);
    setNeedPhoto(null);
    setSheet(null);
    setStages({});
    setPartials([]);
    setScanningState({ mode: "demo", demoId, previewUrl: null, count: 1, adding: false });

    await streamScan(
      {
        mode: "demo",
        demoId,
        ...(profileFlags ? { profileFlags } : {}),
      },
      {
        onStage: (e) => {
          if (runIdRef.current !== runId) return;
          setStages((prev) => ({ ...prev, [e.id]: { status: e.status, detail: e.detail } }));
        },
        onPartial: (e) => {
          if (runIdRef.current !== runId) return;
          setPartials((prev) => [...prev, e]);
        },
        onResult: (e) => {
          if (runIdRef.current !== runId) return;
          setEnvelope(e);
          setNeedPhoto(null);
          setScanningState(null);
          setNav("home");
          void persist(e, null);
        },
        onError: (e) => {
          if (runIdRef.current !== runId) return;
          setScanningState(null);
          setError(e);
        },
      },
      controller.signal,
    );
  }

  /* Files */
  async function prepareFiles(files: File[]): Promise<PreparedImage[]> {
    const out: PreparedImage[] = [];
    for (const f of files) {
      try {
        out.push(await prepareImage(f, f.name || "label.jpg"));
      } catch (err) {
        const code = (err as Error & { code?: string })?.code;
        showNotice(code === "IMAGE_TOO_LARGE" ? "error.IMAGE_TOO_LARGE" : "error.IMAGE_DECODE");
      }
    }
    return out;
  }

  async function handleFiles(files: File[], opts: { append: boolean }) {
    if (files.length === 0 || scanningRef.current || preparingRef.current) return;
    preparingRef.current = true;
    setPreparing(true);
    try {
      const append = opts.append && (photosRef.current.length > 0 || Boolean(barcodeRef.current));
      const room = MAX_PHOTOS - (append ? photosRef.current.length : 0);
      if (room <= 0) {
        showNotice("notice.maxPhotos");
        return;
      }
      const prepared = (await prepareFiles(files)).slice(0, room);
      if (prepared.length === 0) return;
      if (append) {
        const all = [...photosRef.current, ...prepared];
        photosRef.current = all;
        void runLive(all, barcodeRef.current, true);
      } else {
        resetPhotos();
        photosRef.current = prepared;
        setEnvelope(null);
        setNeedPhoto(null);
        void runLive(prepared, null, false);
      }
    } finally {
      preparingRef.current = false;
      setPreparing(false);
    }
  }

  /* Camera */
  function openCameraFor(angle: RequestedAngle | null, opts?: { keepCartContext?: boolean }) {
    if (scanningRef.current) return;
    if (!opts?.keepCartContext && !angle) {
      // Si se abre desde la barra inferior estando en Carrito, conserva contexto de carrito
      const inCartContext = nav === "cart";
      cartScanActiveRef.current = inCartContext;
      setCartScanActive(inCartContext);
      if (!inCartContext) {
        replaceTargetRef.current = null;
        setReplaceTarget(null);
      }
    }
    cameraModeRef.current = angle ? "append" : "new";
    setCameraGuided(angle);
    setCameraOpen(true);
  }

  function closeCamera(opts?: { cancelled?: boolean }) {
    setCameraOpen(false);
    setCameraGuided(null);
    // Si el usuario cerró/canceló la cámara sin capturar, limpiamos replaceTarget
    // para que un escaneo futuro no sobrescriba por error un producto del carrito.
    if (opts?.cancelled) {
      replaceTargetRef.current = null;
      setReplaceTarget(null);
      cartScanActiveRef.current = false;
      setCartScanActive(false);
    }
  }

  async function onCameraCapture(blob: Blob, code: string | null) {
    const mode = cameraModeRef.current;
    if (mode === "append" && photosRef.current.length >= MAX_PHOTOS) {
      showNotice("notice.maxPhotos");
      throw new Error("MAX_PHOTOS");
    }
    let prepared: PreparedImage;
    try {
      prepared = await prepareImage(blob, "camera.jpg");
    } catch (err) {
      showNotice("error.IMAGE_DECODE");
      throw err;
    }
    closeCamera();

    if (mode === "append") {
      // Preserva el código de barras previo incluso cuando el resultado vino de
      // /api/barcode (photosRef vacío) para no dividir el producto en dos registros.
      const keptBarcode = code ?? barcodeRef.current;
      if (keptBarcode) barcodeRef.current = keptBarcode;
      const all = photosRef.current.length > 0 ? [...photosRef.current, prepared] : [prepared];
      photosRef.current = all;
      void runLive(all, keptBarcode, true);
    } else {
      resetPhotos();
      if (code) barcodeRef.current = code;
      photosRef.current = [prepared];
      setEnvelope(null);
      setNeedPhoto(null);
      void runLive([prepared], code, false);
    }
  }

  function onCameraUpload(files: File[]) {
    const mode = cameraModeRef.current;
    closeCamera();
    void handleFiles(files, { append: mode === "append" });
  }

  const demoDeepLinkRef = useRef(false);
  useEffect(() => {
    if (demoDeepLinkRef.current) return;
    let id: string | null = null;
    try { id = new URLSearchParams(window.location.search).get("demo"); } catch { id = null; }
    if (!id) return;
    demoDeepLinkRef.current = true;
    void runDemo(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!health || healthError || autoCameraTriedRef.current || demoDeepLinkRef.current) return;
    autoCameraTriedRef.current = true;
    let forced = false;
    try { forced = new URLSearchParams(window.location.search).get("scan") === "1"; } catch { forced = false; }
    if (forced) openCameraFor(null);
  }, [health, healthError]);

  /* Navigation & actions */
  function navigate(tab: NavKey) {
    setSheet(null);
    setError(null);
    if (tab === "home") {
      goHome();
      return;
    }
    setFromCart(false);
    setCartScanActive(false);
    cartScanActiveRef.current = false;
    setNav(tab);
    window.scrollTo({ top: 0 });
  }

  function goHome() {
    cancelScan();
    resetPhotos();
    replaceTargetRef.current = null;
    setReplaceTarget(null);
    cartScanActiveRef.current = false;
    setCartScanActive(false);
    setFromCart(false);
    setEnvelope(null);
    setNeedPhoto(null);
    setSheet(null);
    setError(null);
    setNav("home");
    window.scrollTo({ top: 0 });
  }

  function retryRadar() {
    if (scanningRef.current || photosRef.current.length === 0) return;
    void runLive(photosRef.current, barcodeRef.current, true);
  }

  function retryFromError() {
    const action = lastActionRef.current;
    setError(null);
    if (!action) return;
    if (action.kind === "demo") void runDemo(action.demoId);
    else void runLive(action.photos, action.barcode, action.adding);
  }

  if (sheet) lastSheetRef.current = sheet;
  const shownSheet = sheet ?? lastSheetRef.current;
  const activeResult = envelope ? envelope.result[lang] : null;
  const sheetHead = shownSheet && activeResult ? sheetHeader(shownSheet, activeResult, t, lang) : null;

  const busy = Boolean(scanning) || preparing;
  const headerStatus: "live" | "demo" | "offline" = !online ? "offline" : health?.aiConfigured ? "live" : "demo";
  const inCart = Boolean(
    envelope && basket.some((b) => isSameBasketProduct(b, envelope)),
  );

  return (
    <>
      <DesignTokens />
      <IntroSplash hidden={cameraOpen} />
      <div style={{ position: "relative", zIndex: 1, display: "flex", flexDirection: "column", minHeight: "100dvh", background: "var(--bg)" }}>
        {!cameraOpen && !scanning && <Header status={headerStatus} onHome={goHome} />}
        {!cameraOpen && !scanning && !envelope && (
          <TodayMealBanner
            meal={todayMeal}
            onOpen={(m) => {
              setInitialRecipe(m.recipe);
              setRecipesOpen(true);
            }}
            onDismiss={() => {
              dismissTodayBanner();
              setTodayMeal(null);
            }}
          />
        )}

        <AnimatePresence mode="wait" initial={false}>
          {nav === "cart" ? (
            <motion.div key="cart" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
              <CartView
                items={basket}
                onScan={scanFromCart}
                onReplace={replaceInBasket}
                onRemove={removeFromBasket}
                onOpenItem={openBasketItem}
                onOpenRecipes={() => setRecipesOpen(true)}
                onClear={() => {
                  setBasket([]);
                  saveBasket([]);
                }}
              />
            </motion.div>
          ) : nav === "history" ? (
            <motion.div key="history" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
              <HistoryView
                records={history}
                onOpenRecord={openRecord}
                onDelete={(id) => void removeRecord(id)}
                onClear={() => void wipeHistory()}
                onScan={() => openCameraFor(null)}
              />
            </motion.div>
          ) : nav === "profile" ? (
            <motion.main key="profile" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }} style={{ maxWidth: 760, width: "100%", margin: "0 auto", padding: "18px 16px 120px" }}>
              <ProfilePanel
                onProfileChange={(flags) => {
                  setProfileFlags(flags);
                  if (flags.allergenFlags.length > 0 || flags.strictSodium || flags.strictAddedSugar || flags.isChild || flags.isPregnant) {
                    bumpLumi({ kind: "profile_configured" });
                  }
                }}
                onDataCleared={() => {
                  setHistory([]);
                  setBasket([]);
                  setProfileFlags(null);
                  setLumiProgress(loadLumiProgress());
                  showToast(lang === "es" ? "Datos locales borrados" : "Local data cleared");
                }}
              />
            </motion.main>
          ) : envelope ? (
            <motion.div key="result" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
              <ResultView
                envelope={envelope}
                needPhoto={needPhoto}
                photoCount={photosRef.current.length}
                addingPhoto={preparing}
                onOpenSheet={setSheet}
                onNewScan={goHome}
                onTakePhoto={openCameraFor}
                onAddFiles={(files) => void handleFiles(files, { append: true })}
                onRetryRadar={envelope && !envelope.meta.demo && photosRef.current.length > 0 ? retryRadar : undefined}
                inCart={inCart}
                cartCount={basket.length}
                fromCart={fromCart}
                cartScanActive={cartScanActive}
                onAddToCart={() => addEnvelopeToBasket(envelope, photosRef.current[0]?.thumb ?? null)}
                onOpenBasket={() => navigate("cart")}
                onExploreLabel={(category) => bumpLumi({ kind: "label_explore", category })}
              />
            </motion.div>
          ) : (
            <motion.div key="home" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
              <HomeView
                health={health}
                healthError={healthError}
                onRetryHealth={() => void loadHealth()}
                onOpenCamera={(g) => openCameraFor(g ?? null)}
                onPickFiles={(files) => void handleFiles(files, { append: false })}
                onBarcodeLookup={(code) => {
            closeCamera();
            void lookupBarcode(code);
          }}
                barcodeLoading={barcodeLoading}
                onDemo={(demoId) => void runDemo(demoId)}
                recentHistory={history}
                onOpenRecord={openRecord}
                busy={busy}
                preparing={preparing}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {!cameraOpen && !scanning && (
          <BottomNav
            active={nav}
            onNavigate={navigate}
            onScan={() => openCameraFor(null)}
            cartCount={basket.length}
            historyCount={history.length}
            lang={lang}
          />
        )}

        <CameraView
          open={cameraOpen}
          onClose={() => closeCamera({ cancelled: true })}
          guided={cameraGuided}
          busy={preparing}
          contextBanner={
            replaceTarget
              ? lang === "es"
                ? `Reemplazando: ${replaceTarget.title.slice(0, 26)}${replaceTarget.score !== null ? ` (${replaceTarget.score})` : ""}`
                : `Replacing: ${replaceTarget.title.slice(0, 26)}${replaceTarget.score !== null ? ` (${replaceTarget.score})` : ""}`
              : cartScanActive
                ? lang === "es"
                  ? "Escaneando para añadir a tu carrito"
                  : "Scanning to add to your cart"
                : null
          }
          onCapture={onCameraCapture}
          onUpload={onCameraUpload}
          onBarcodeLookup={(code) => {
            closeCamera();
            void lookupBarcode(code);
          }}
        />

        {scanning && (
          <ScanOverlay
            key="scan"
            scanning={scanning}
            stages={stages}
            partials={partials}
            onCancel={cancelScan}
          />
        )}

        <ErrorDialog
          error={error}
          canRetry={Boolean(error?.retryable && lastActionRef.current)}
          hasResult={Boolean(envelope) && error !== null}
          onRetry={retryFromError}
          onDismiss={() => setError(null)}
          onTryDemo={() => {
            setError(null);
            void runDemo("granola");
          }}
        />

        <Sheet open={sheet !== null} onClose={() => setSheet(null)} title={sheetHead?.title ?? ""} eyebrow={sheetHead?.eyebrow}>
          {shownSheet && envelope && (
            <SheetContents sheet={shownSheet} result={envelope.result[lang]} meta={envelope.meta} />
          )}
        </Sheet>

        <LumiCompanion
          nav={nav}
          result={envelope ? envelope.result[lang] : null}
          needPhoto={Boolean(needPhoto)}
          needPhotoAngle={needPhoto?.angle ?? null}
          scanning={Boolean(scanning)}
          barcodeLoading={barcodeLoading}
          cameraOpen={cameraOpen}
          modalOpen={sheet !== null || error !== null}
          online={online}
          basket={basket}
          history={history}
          profileFlags={profileFlags}
          progressOverride={lumiProgress}
          onProgressChange={setLumiProgress}
          onAction={(action: LumiAction) => {
            switch (action.kind) {
              case "open_breakdown":
                setSheet({ kind: "breakdown" });
                break;
              case "open_camera":
                openCameraFor(null);
                break;
              case "open_profile":
                navigate("profile");
                break;
              case "open_cart":
                navigate("cart");
                break;
              case "open_recipes":
                setRecipesOpen(true);
                break;
              case "open_demo":
                void runDemo("granola");
                break;
              case "replace_item":
                if (action.payload) replaceInBasket(action.payload);
                break;
            }
          }}
        />

        <CelebrationToast celebration={celebration} onClose={() => setCelebration(null)} />

        <RecipeStudioModal
          open={recipesOpen}
          onClose={() => {
            setRecipesOpen(false);
            setInitialRecipe(null);
          }}
          initialRecipe={initialRecipe}
          cartTitles={
            basket.length > 0
              ? basket.map((b) => b.title)
              : envelope
                ? [resultTitle(envelope.result[lang])]
                : []
          }
          onMealScheduled={(msg) => showToast(msg)}
        />

        <div style={{ pointerEvents: "none", position: "fixed", bottom: "max(88px, calc(env(safe-area-inset-bottom) + 84px))", left: 0, right: 0, zIndex: 80, display: "flex", justifyContent: "center", padding: "0 16px" }}>
          {(notice || toastText) && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              style={{
                padding: "9px 16px",
                borderRadius: 9999,
                background: "var(--bg-elev)",
                border: "1px solid var(--accent)",
                color: "var(--ink)",
                fontSize: 12.5,
                fontWeight: 650,
                boxShadow: "0 10px 28px rgba(0,0,0,0.35)",
              }}
              role="status"
            >
              {toastText ?? (notice ? t(notice) : "")}
            </motion.div>
          )}
        </div>
      </div>
    </>
  );
}
