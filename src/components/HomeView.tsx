"use client";

import { useState, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import { motion } from "motion/react";
import { Camera, ImageUp, ArrowRight, Barcode, Search, Loader2 } from "lucide-react";
import { Button, Chip, Card } from "./UI";
import { ProductImage } from "./ProductImage";
import { DEMO_FIXTURES } from "@/lib/demo/fixtures";
import type { HealthResponse } from "@/lib/contracts/stream";
import type { HistoryRecord } from "@/lib/client/history";
import { resultTitle } from "@/lib/client/nutritionView";
import { usePrefs } from "@/components/providers";

const LeafScene3D = dynamic(() => import("@/components/three/LeafScene3D"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        width: "100%",
        height: 164,
        borderRadius: 24,
        background: "radial-gradient(circle at 50% 42%, var(--accent-soft), transparent 64%)",
      }}
    />
  ),
});

interface HomeViewProps {
  health: HealthResponse | null;
  healthError: boolean;
  onRetryHealth: () => void;
  onOpenCamera: (guided?: "front_of_pack" | "nutrition_facts" | "ingredients_list" | "barcode" | null) => void;
  onPickFiles: (files: File[]) => void;
  onBarcodeLookup: (barcode: string) => void;
  barcodeLoading?: boolean;
  onDemo: (demoId: string) => void;
  recentHistory?: HistoryRecord[];
  onOpenRecord?: (rec: HistoryRecord) => void;
  busy: boolean;
  preparing: boolean;
}

function imageFiles(list: FileList | File[] | null): File[] {
  if (!list) return [];
  return Array.from(list).filter((f) => f.type.startsWith("image/"));
}

export function HomeView({
  healthError,
  onRetryHealth,
  onOpenCamera,
  onPickFiles,
  onBarcodeLookup,
  barcodeLoading = false,
  onDemo,
  recentHistory = [],
  onOpenRecord,
  busy,
}: HomeViewProps) {
  const { lang } = usePrefs();
  const es = lang === "es";
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [barcode, setBarcode] = useState("");
  const openPicker = useCallback(() => fileInputRef.current?.click(), []);

  const submitBarcode = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = barcode.replace(/\D/g, "");
    if (digits.length >= 8 && digits.length <= 14) {
      onBarcodeLookup(digits);
    }
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        multiple
        style={{ display: "none" }}
        onChange={(e) => {
          const files = imageFiles(e.target.files);
          if (files.length > 0) {
            e.target.value = "";
            onPickFiles(files);
          }
        }}
        aria-hidden="true"
        tabIndex={-1}
      />

      <main style={{ maxWidth: 760, margin: "0 auto", padding: "12px 16px 124px" }}>
        {/* Compact Hero */}
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          style={{ textAlign: "center", padding: "6px 8px 20px" }}
        >
          <div style={{ width: "100%", maxWidth: 230, margin: "0 auto 4px" }}>
            <LeafScene3D height={164} />
          </div>

          <h1
            className="pls-display"
            style={{
              fontSize: "clamp(28px, 7.2vw, 42px)",
              fontWeight: 780,
              color: "var(--ink)",
              margin: "0 0 10px",
              lineHeight: 1.06,
            }}
          >
            {es ? "Descubre qué hay en tu comida" : "Know what's in your food"}
          </h1>

          <p
            style={{
              fontSize: 15,
              lineHeight: 1.6,
              color: "var(--ink-muted)",
              maxWidth: 460,
              margin: "0 auto 22px",
            }}
          >
            {es
              ? "Escanea una etiqueta o busca por código de barras. Puntuación determinista, ingredientes y alertas verificadas."
              : "Scan any label or look up a barcode. Deterministic score, ingredient audit, and verified safety alerts."}
          </p>

          {/* Primary CTAs side-by-side cleanly on one line */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, maxWidth: 420, margin: "0 auto" }}>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={() => onOpenCamera(null)}
              disabled={busy}
              leftIcon={<Camera size={19} strokeWidth={2.2} />}
              style={{ whiteSpace: "nowrap", padding: "0 14px", fontSize: 15 }}
            >
              {es ? "Escanear" : "Scan"}
            </Button>
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              onClick={openPicker}
              disabled={busy}
              leftIcon={<ImageUp size={19} strokeWidth={2} />}
              style={{ whiteSpace: "nowrap", padding: "0 14px", fontSize: 15, color: "var(--ink)", borderColor: "var(--stroke-strong)" }}
            >
              {es ? "Subir foto" : "Upload"}
            </Button>
          </div>

          {/* Instant Barcode Lookup Bar (zero AI cost!) */}
          <form
            onSubmit={submitBarcode}
            style={{
              maxWidth: 420,
              margin: "16px auto 0",
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "5px 6px 5px 12px",
              borderRadius: 16,
              border: "1px solid var(--stroke)",
              background: "var(--glass)",
            }}
          >
            <Barcode size={18} style={{ color: "var(--accent)", flexShrink: 0 }} />
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value.replace(/\D/g, "").slice(0, 14))}
              placeholder={es ? "Código EAN / UPC (ej. 049000042566)" : "EAN / UPC barcode (e.g. 049000042566)"}
              style={{
                flex: 1,
                minWidth: 0,
                background: "transparent",
                border: "none",
                outline: "none",
                color: "var(--ink)",
                fontSize: 13.5,
                fontFamily: "var(--font-mono, monospace)",
              }}
            />
            <button
              type="submit"
              disabled={barcode.length < 8 || barcodeLoading || busy}
              aria-label={es ? "Buscar código" : "Lookup barcode"}
              style={{
                minWidth: 38,
                height: 38,
                borderRadius: 12,
                border: "none",
                background: barcode.length >= 8 ? "var(--accent)" : "var(--surface-2)",
                color: barcode.length >= 8 ? "#05230f" : "var(--ink-faint)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: barcode.length >= 8 && !barcodeLoading ? "pointer" : "default",
                flexShrink: 0,
              }}
            >
              {barcodeLoading ? <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} /> : <Search size={16} strokeWidth={2.4} />}
            </button>
          </form>

          {healthError && (
            <div
              style={{
                marginTop: 16,
                padding: "12px 16px",
                borderRadius: 14,
                background: "var(--amber-soft)",
                border: "1px solid var(--amber)",
                color: "var(--amber)",
                display: "flex",
                alignItems: "center",
                gap: 10,
                textAlign: "left",
              }}
            >
              <span style={{ flex: 1, fontSize: 13 }}>
                {es ? "Sin conexión al servidor." : "Unable to reach server."}
              </span>
              <Button variant="ghost" size="sm" onClick={onRetryHealth}>
                {es ? "Reintentar" : "Retry"}
              </Button>
            </div>
          )}
        </motion.section>

        {/* Recent Scans Horizontal Strip */}
        {recentHistory.length > 0 && onOpenRecord && (
          <section style={{ marginTop: 8, marginBottom: 24 }}>
            <div className="pls-eyebrow" style={{ marginBottom: 10, paddingLeft: 2 }}>
              {es ? "Escaneados recientemente" : "Recently scanned"}
            </div>
            <div className="pls-snap">
              {recentHistory.slice(0, 6).map((rec) => {
                const res = rec.result[lang];
                const score = res.deterministic_verdict.score_0_to_100;
                const sColor =
                  score === null ? "var(--ink-faint)" : score >= 70 ? "var(--botanical)" : score >= 50 ? "var(--amber)" : "var(--crimson)";
                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => onOpenRecord(rec)}
                    className="pls-snap-item pls-glass"
                    style={{
                      width: 146,
                      padding: 10,
                      borderRadius: 18,
                      textAlign: "left",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <ProductImage
                        src={res.product_identity.image_url ?? rec.thumb}
                        brandLogoUrl={res.product_identity.brand_logo_url}
                        alt={resultTitle(res)}
                        fallbackLetter={(res.product_identity.brand || resultTitle(res) || "?").slice(0, 1).toUpperCase()}
                        size={44}
                        radius={12}
                      />
                      <span className="pls-display" style={{ fontSize: 18, fontWeight: 800, color: sColor, fontVariantNumeric: "tabular-nums" }}>
                        {score ?? "—"}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: 680,
                        color: "var(--ink)",
                        lineHeight: 1.25,
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {resultTitle(res)}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Demo cards */}
        <section style={{ marginTop: 10 }}>
          <div style={{ marginBottom: 14, paddingLeft: 2 }}>
            <div className="pls-eyebrow">{es ? "Ejemplos interactivos" : "Interactive demos"}</div>
            <h2 className="pls-display" style={{ fontSize: 20, fontWeight: 740, color: "var(--ink)", margin: "4px 0 0" }}>
              {es ? "Explora sin cámara" : "Explore without camera"}
            </h2>
          </div>

          <div className="pls-demo">
            {DEMO_FIXTURES.map((fixture, idx) => {
              const score = idx === 0 ? 100 : 49;
              const good = idx === 0;
              return (
                <Card
                  key={fixture.id}
                  interactive
                  onClick={() => !busy && onDemo(fixture.id)}
                  style={{
                    padding: 16,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    minHeight: 164,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                    <div>
                      <Chip variant={good ? "success" : "warning"} size="sm">
                        {good ? (es ? "Excelente" : "Excellent") : (es ? "Revisar" : "Watch")}
                      </Chip>
                      <h3 style={{ margin: "10px 0 0", fontSize: 17, fontWeight: 720, lineHeight: 1.2, color: "var(--ink)" }}>
                        {fixture.title[lang]}
                      </h3>
                    </div>
                    <div
                      style={{
                        minWidth: 46,
                        height: 46,
                        borderRadius: 14,
                        flexShrink: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: good ? "var(--botanical-soft)" : "var(--amber-soft)",
                        border: `1px solid ${good ? "var(--botanical)" : "var(--amber)"}`,
                        color: good ? "var(--botanical)" : "var(--amber)",
                        fontSize: 19,
                        fontWeight: 800,
                      }}
                    >
                      {score}
                    </div>
                  </div>
                  <div style={{ marginTop: 14, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 12, color: "var(--ink-faint)", lineHeight: 1.4 }}>
                      {fixture.subtitle[lang]}
                    </span>
                    <ArrowRight size={15} style={{ color: "var(--accent)", flexShrink: 0 }} />
                  </div>
                </Card>
              );
            })}
          </div>
        </section>

        <p style={{ marginTop: 28, fontSize: 11.5, color: "var(--ink-faint)", textAlign: "center" }}>
          {es
            ? "Motor determinista v2.0 · OFF + UPCitemdb + USDA + openFDA + Wikimedia Logos"
            : "Deterministic engine v2.0 · OFF + UPCitemdb + USDA + openFDA + Wikimedia Logos"}
        </p>
      </main>
    </>
  );
}

export default HomeView;
