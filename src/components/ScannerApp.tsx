"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ShoppingBasket } from "lucide-react";
import { DesignTokens } from "@/components/DesignTokens";
import { IntroSplash } from "@/components/IntroSplash";
import { BottomNav } from "@/components/BottomNav";
import { BasketSheet, loadBasket, saveBasket, basketItemFromResult, recordTripToday, type BasketItem } from "@/components/Supermarket";
import { CameraView } from "@/components/CameraView";
import { ErrorDialog } from "@/components/ErrorDialog";
import { Header } from "@/components/Header";
import { HistorySheet } from "@/components/HistorySheet";
import { HomeView } from "@/components/HomeView";
import { ResultView } from "@/components/ResultView";
import { ScanOverlay, type ScanState, type StageMap } from "@/components/ScanOverlay";
import { Sheet } from "@/components/Sheet";
import { SheetContents, sheetHeader } from "@/components/SheetContents";
import { usePrefs } from "@/components/providers";
import type { SheetState } from "@/components/resultTypes";
import type { RequestedAngle, ScanResult } from "@/lib/contracts/schemas";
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
  getProfile,
  listHistory,
  newHistoryId,
  profileToRuleFlags,
  saveHistory,
  type HistoryRecord,
} from "@/lib/client/history";
import type { ProfileRuleFlags, ScanContextOverride } from "@/lib/contracts/schemas";
import { isMobileLike, useOnline } from "@/lib/client/hooks";
import { hasAnyNutrient } from "@/lib/client/nutritionView";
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

  /* Base state */
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [envelope, setEnvelope] = useState<ResultEnvelope | null>(null);
  const [needPhoto, setNeedPhoto] = useState<RequestPhotoEvent | null>(null);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [error, setError] = useState<ErrorEvent | null>(null);
  const [notice, setNotice] = useState<DictKey | null>(null);

  /* Profile v2.0 */
  const [profileFlags, setProfileFlags] = useState<ProfileRuleFlags | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);

  /* Scanning */
  const [scanning, setScanning] = useState<ScanState | null>(null);
  const [stages, setStages] = useState<StageMap>({});
  const [partials, setPartials] = useState<PartialRadarEvent[]>([]);

  /* Camera */
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraGuided, setCameraGuided] = useState<RequestedAngle | null>(null);

  /* Modo supermercado (canasta local) */
  const [supermarketMode, setSupermarketMode] = useState(false);
  const [basket, setBasket] = useState<BasketItem[]>([]);
  const [basketOpen, setBasketOpen] = useState(false);
  const supermarketModeRef = useRef(false);
  supermarketModeRef.current = supermarketMode;
  const replaceTargetRef = useRef<string | null>(null);

  useEffect(() => {
    setBasket(loadBasket());
  }, []);

  // Cada cambio de canasta queda registrado como visita de supermercado de hoy.
  useEffect(() => {
    if (supermarketMode && basket.length > 0) recordTripToday(basket);
  }, [supermarketMode, basket]);

  function addToBasket(e: ResultEnvelope, thumb: string | null) {
    if (!supermarketModeRef.current) return;
    const item = basketItemFromResult(e.result.es, thumb);
    const target = replaceTargetRef.current;
    replaceTargetRef.current = null;
    setBasket((prev) => {
      let next: BasketItem[];
      if (target && prev.some((x) => x.id === target)) {
        next = prev.map((x) => (x.id === target ? item : x));
      } else {
        next = [item, ...prev];
      }
      saveBasket(next);
      return next;
    });
  }

  function removeFromBasket(id: string) {
    setBasket((prev) => {
      const next = prev.filter((x) => x.id !== id);
      saveBasket(next);
      return next;
    });
  }

  function replaceInBasket(id: string) {
    replaceTargetRef.current = id;
    setBasketOpen(false);
    openCameraFor(null);
  }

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

  /* Helpers */
  function showNotice(key: DictKey) {
    setNotice(key);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 4200);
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
      // Red de seguridad: si el stream no responde, nunca dejar la UI colgada.
      scanWatchdogRef.current = window.setTimeout(() => {
        if (!scanningRef.current) return;
        try {
          abortRef.current?.abort();
        } catch {
          /* noop */
        }
        scanningRef.current = null;
        setScanning(null);
        setError({
          code: "SCAN_TIMEOUT",
          detail: "El escaneo tardó demasiado. Revisa tu conexión e inténtalo otra vez.",
          retryable: true,
        });
      }, 75000);
    }
  }

  useEffect(() => clearScanWatchdog, []);

  function resetPhotos() {
    for (const p of photosRef.current) {
      try { URL.revokeObjectURL(p.previewUrl); } catch {}
    }
    photosRef.current = [];
    barcodeRef.current = null;
  }

  /* Health */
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
    void getProfile().then((p) => {
      setProfileFlags(p ? profileToRuleFlags(p) : null);
      setProfileLoaded(true);
    });
  }, [loadHealth]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  /* History */
  async function persist(env: ResultEnvelope, thumb: string | null) {
    const rec: HistoryRecord = {
      id: newHistoryId(),
      savedAt: Date.now(),
      thumb,
      result: env.result,
      meta: env.meta,
    };
    await saveHistory(rec);
    const list = await listHistory();
    setHistory(list);
  }

  function openHistory() {
    setSheet(null);
    setHistoryOpen(true);
    void listHistory().then(setHistory);
  }

  function openRecord(rec: HistoryRecord) {
    cancelScan();
    resetPhotos();
    setEnvelope({ result: rec.result, meta: rec.meta });
    setNeedPhoto(null);
    setHistoryOpen(false);
    setSheet(null);
    setError(null);
    window.scrollTo({ top: 0 });
  }

  async function removeRecord(id: string) {
    await deleteHistory(id);
    setHistory(await listHistory());
  }

  async function wipeHistory() {
    await clearHistory();
    setHistory(await listHistory());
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
          void persist(e, photos[0]?.thumb ?? null);
          addToBasket(e, photos[0]?.thumb ?? null);
        },
        onError: (e) => {
          if (runIdRef.current !== runId) return;
          setScanningState(null);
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
      { mode: "demo", demoId },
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
          void persist(e, null);
          addToBasket(e, null);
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
    if (files.length === 0) return;
    if (scanningRef.current || preparingRef.current) return;
    preparingRef.current = true;
    setPreparing(true);
    try {
      const append = opts.append && photosRef.current.length > 0;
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
  function openCameraFor(angle: RequestedAngle | null) {
    if (scanningRef.current) return;
    cameraModeRef.current = angle ? "append" : "new";
    setCameraGuided(angle);
    setCameraOpen(true);
  }

  function closeCamera() {
    setCameraOpen(false);
    setCameraGuided(null);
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
    if (code) barcodeRef.current = code;
    closeCamera();

    if (mode === "append" && photosRef.current.length > 0) {
      const all = [...photosRef.current, prepared];
      photosRef.current = all;
      void runLive(all, code ?? barcodeRef.current, true);
    } else {
      resetPhotos();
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

  // Deep-link ?demo=<id>: dispara un ejemplo completo (útil para probar y compartir).
  useEffect(() => {
    if (demoDeepLinkRef.current) return;
    let id: string | null = null;
    try {
      id = new URLSearchParams(window.location.search).get("demo");
    } catch {
      id = null;
    }
    if (!id) return;
    demoDeepLinkRef.current = true;
    void runDemo(id);
  }, []);

  useEffect(() => {
    if (!health || healthError || autoCameraTriedRef.current) return;
    if (demoDeepLinkRef.current) return;
    autoCameraTriedRef.current = true;
    let forced = false;
    try {
      forced = new URLSearchParams(window.location.search).get("scan") === "1";
    } catch {
      forced = false;
    }
    if (forced || (isMobileLike() && health.aiConfigured)) {
      openCameraFor(null);
    }
  }, [health, healthError]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (cameraOpenRef.current || scanningRef.current) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const it of Array.from(items)) {
        if (it.kind === "file" && it.type.startsWith("image/")) {
          const f = it.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void handleFiles(files, { append: envelopeRef.current !== null });
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  /* UI Actions */
  function goHome() {
    cancelScan();
    resetPhotos();
    setEnvelope(null);
    setNeedPhoto(null);
    setSheet(null);
    setError(null);
    setHistoryOpen(false);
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

  function demoFromError() {
    setError(null);
    void runDemo("granola");
  }

  function openProfile() {
    setSheet({ kind: "profile" });
  }

  /* Render */
  if (sheet) lastSheetRef.current = sheet;
  const shownSheet = sheet ?? lastSheetRef.current;
  const activeResult = envelope ? envelope.result[lang] : null;
  const sheetHead = shownSheet && activeResult ? sheetHeader(shownSheet, activeResult, t) : null;

  const busy = Boolean(scanning) || preparing;
  const canRetryRadar =
    envelope !== null && !envelope.meta.demo && photosRef.current.length > 0 ? retryRadar : undefined;

  return (
    <>
      <DesignTokens />
      <IntroSplash hidden={cameraOpen} />
      <div aria-hidden="true">
        <div className="pls-orb pls-orb-a" />
        <div className="pls-orb pls-orb-b" />
        <div className="pls-orb pls-orb-c" />
      </div>
      <div style={{ position: "relative", zIndex: 1, display: "flex", flexDirection: "column", minHeight: "100dvh" }}>
        {!cameraOpen && !scanning ? (
          <Header
            historyCount={history.length}
            onHome={goHome}
            onOpenHistory={openHistory}
            onOpenProfile={openProfile}
          />
        ) : null}

        {/* Barra de modo siempre visible: deja claro qué hace la app ahora */}
        {!cameraOpen && !scanning ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 6,
              padding: "10px 16px 2px",
            }}
          >
            <div
              role="tablist"
              aria-label="Modo de uso"
              style={{
                display: "flex",
                gap: 4,
                padding: 4,
                borderRadius: 9999,
                background: "rgba(255,255,255,0.05)",
                border: "1px solid rgba(248,255,251,0.10)",
              }}
            >
              <button
                role="tab"
                aria-selected={!supermarketMode}
                onClick={() => setSupermarketMode(false)}
                style={{
                  padding: "7px 16px",
                  borderRadius: 9999,
                  border: "none",
                  cursor: "pointer",
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: !supermarketMode ? "#05230f" : "#9fd8c2",
                  background: !supermarketMode ? "linear-gradient(135deg,#6dff9f,#2fd07a)" : "transparent",
                }}
              >
                Análisis
              </button>
              <button
                role="tab"
                aria-selected={supermarketMode}
                onClick={() => setSupermarketMode(true)}
                style={{
                  padding: "7px 16px",
                  borderRadius: 9999,
                  border: "none",
                  cursor: "pointer",
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: supermarketMode ? "#05230f" : "#9fd8c2",
                  background: supermarketMode ? "linear-gradient(135deg,#6dff9f,#2fd07a)" : "transparent",
                }}
              >
                Carrito
              </button>
            </div>
            <span style={{ fontSize: 11.5, color: "#8ab9a8", textAlign: "center" }}>
              {supermarketMode
                ? "Modo carrito: cada escaneo se suma a tu canasta del súper."
                : "Modo análisis: compara y entiende cada producto, sin tocar la canasta."}
            </span>
          </div>
        ) : null}

        {!online ? (
          <div role="status" style={{
            background: "rgba(255,191,61,0.1)", borderBottom: "1px solid #ffbf3d",
            padding: "10px 16px", textAlign: "center", fontSize: 12.5, color: "#ffbf3d",
            display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
          }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" style={{ flexShrink: 0 }}>
              <path d="M1 1l22 22M21 1l-22 22M6.5 13 4 13M17 13h2.5M6.5 11 4 11M17 11h2.5M5 21 4 21M19 21h1M5 3 4 3M19 3h1"/>
            </svg>
            <span><strong>Sin conexión.</strong> Algunas funciones no están disponibles.</span>
          </div>
        ) : null}

        <AnimatePresence mode="wait" initial={false}>
          {envelope ? (
            <motion.div
              key="result"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            >
              <ResultView
                envelope={envelope}
                needPhoto={needPhoto}
                photoCount={photosRef.current.length}
                addingPhoto={preparing}
                onOpenSheet={setSheet}
                onNewScan={goHome}
                onTakePhoto={openCameraFor}
                onAddFiles={(files) => void handleFiles(files, { append: true })}
                onRetryRadar={canRetryRadar}
                inCart={supermarketMode}
                onOpenBasket={() => setBasketOpen(true)}
              />
            </motion.div>
          ) : (
            <motion.div
              key="home"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            >
              <HomeView
                health={health}
                healthError={healthError}
                onRetryHealth={() => void loadHealth()}
                onOpenCamera={(g) => openCameraFor(g ?? null)}
                onPickFiles={(files) => void handleFiles(files, { append: false })}
                onDemo={(demoId) => void runDemo(demoId)}
                onSupermarket={() => {
                  setSupermarketMode(true);
                  openCameraFor(null);
                }}
                supermarketOn={supermarketMode}
                busy={busy}
                preparing={preparing}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {!cameraOpen && !scanning ? (
          <BottomNav
            active={historyOpen ? "history" : "home"}
            historyCount={history.length}
            onHome={goHome}
            onScan={() => openCameraFor(null)}
            onHistory={openHistory}
          />
        ) : null}

        {/* Indicador de modo carrito activo (aún sin productos) */}
        {!cameraOpen && !scanning && supermarketMode && basket.length === 0 ? (
          <div
            style={{
              position: "fixed",
              left: 16,
              bottom: "calc(env(safe-area-inset-bottom, 0px) + 92px)",
              zIndex: 69,
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 14px",
              borderRadius: 9999,
              border: "1px solid rgba(94,255,148,0.35)",
              background: "rgba(10,31,26,0.9)",
              color: "#5eff94",
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            <ShoppingBasket size={14} strokeWidth={2.4} />
            Carrito activo
          </div>
        ) : null}

        {/* Chip flotante de la canasta (modo supermercado) */}
        {!cameraOpen && !scanning && supermarketMode && basket.length > 0 ? (
          <button
            type="button"
            onClick={() => setBasketOpen(true)}
            style={{
              position: "fixed",
              right: 16,
              bottom: "calc(env(safe-area-inset-bottom, 0px) + 92px)",
              zIndex: 69,
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 16px",
              borderRadius: 9999,
              border: "1px solid rgba(94,255,148,0.4)",
              background: "linear-gradient(135deg, #6dff9f, #2fd07a)",
              color: "#05230f",
              fontSize: 13,
              fontWeight: 800,
              cursor: "pointer",
              boxShadow: "0 14px 30px -12px rgba(94,255,148,0.7)",
            }}
          >
            <ShoppingBasket size={16} strokeWidth={2.4} />
            Canasta ({basket.length})
          </button>
        ) : null}

        <BasketSheet
          open={basketOpen}
          onClose={() => setBasketOpen(false)}
          items={basket}
          onClear={() => {
            setBasket([]);
            saveBasket([]);
          }}
          onReplace={replaceInBasket}
          onRemove={removeFromBasket}
        />

        <CameraView
          open={cameraOpen}
          onClose={closeCamera}
          guided={cameraGuided}
          busy={preparing}
          onCapture={onCameraCapture}
          onUpload={onCameraUpload}
        />

        {scanning ? (
          <ScanOverlay
            key="scan"
            scanning={scanning}
            stages={stages}
            partials={partials}
            onCancel={cancelScan}
          />
        ) : null}

        <ErrorDialog
          error={error}
          canRetry={Boolean(error?.retryable && lastActionRef.current)}
          hasResult={Boolean(envelope) && error !== null}
          onRetry={retryFromError}
          onDismiss={() => setError(null)}
          onTryDemo={demoFromError}
        />

        <Sheet
          open={sheet !== null}
          onClose={() => setSheet(null)}
          title={sheetHead?.title ?? ""}
          eyebrow={sheetHead?.eyebrow}
        >
          {shownSheet && envelope ? (
            <SheetContents
              sheet={shownSheet}
              result={envelope.result[lang]}
              meta={envelope.meta}
            />
          ) : null}
        </Sheet>

        <HistorySheet
          open={historyOpen}
          onClose={() => setHistoryOpen(false)}
          records={history}
          onOpenRecord={openRecord}
          onDelete={(id) => void removeRecord(id)}
          onClear={() => void wipeHistory()}
        />

        <div style={{ pointerEvents: "none", position: "fixed", bottom: "max(20px,env(safe-area-inset-bottom))", left: 0, right: 0, zIndex: 78, display: "flex", justifyContent: "center", padding: "0px 16px" }}>
          {notice && (
            <motion.div
              key="notice"
              initial={{ opacity: 0, y: 14, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              style={{
                display: "flex", alignItems: "center", gap: 10,
                padding: "10px 16px", borderRadius: 9999,
                background: "rgba(255,191,61,0.14)", border: "1px solid #ffbf3d",
                color: "#ffbf3d", fontSize: 13, fontWeight: 500,
                maxWidth: "90vw", boxShadow: "0 12px 32px rgba(0,0,0,0.24)",
              }}
              role="status"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" style={{ flexShrink: 0 }}>
                <path d="M12 9v4M12 17h.01"/>
              </svg>
              <span style={{ minWidth: 0 }}>{t(notice)}</span>
            </motion.div>
          )}
        </div>
      </div>
    </>
  );
}