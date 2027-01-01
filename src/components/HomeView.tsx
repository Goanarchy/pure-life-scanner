"use client";

import { useState, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import { motion } from "motion/react";

const LeafScene3D = dynamic(() => import("@/components/three/LeafScene3D"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        width: "100%",
        height: 180,
        borderRadius: 28,
        background: "radial-gradient(circle at 50% 40%, rgba(94,255,148,0.16), transparent 62%)",
      }}
    />
  ),
});
import { Camera, ImageUp, Sparkles, ShieldCheck, Wand2, ArrowRight, ScanLine, ShoppingBasket } from "lucide-react";
import { Button, Card, Chip } from "./UI";
import { DEMO_FIXTURES } from "@/lib/demo/fixtures";
import type { HealthResponse } from "@/lib/contracts/stream";

interface HomeViewProps {
  health: HealthResponse | null;
  healthError: boolean;
  onRetryHealth: () => void;
  onOpenCamera: (guided?: "front_of_pack" | "nutrition_facts" | "ingredients_list" | "barcode" | null) => void;
  onPickFiles: (files: File[]) => void;
  onDemo: (demoId: string) => void;
  onSupermarket: () => void;
  supermarketOn: boolean;
  busy: boolean;
  preparing: boolean;
}

function imageFiles(list: FileList | File[] | null): File[] {
  if (!list) return [];
  return Array.from(list).filter((f) => f.type.startsWith("image/"));
}

export function HomeView({ health, healthError, onRetryHealth, onOpenCamera, onPickFiles, onDemo, onSupermarket, supermarketOn, busy, preparing }: HomeViewProps) {
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const openPicker = useCallback(() => fileInputRef.current?.click(), []);

  const copy = {
    hello: "Descubre qué hay en tu comida",
    sub: "Escanea cualquier etiqueta y te explicamos qué significa, simple y claro.",
    scan: "Escanear ahora",
    upload: "Subir foto",
    tip: "Mejor con buena luz y sin reflejos. Enfoca la etiqueta completa.",
    how: "Así de fácil",
    s1: "Apunta", s1b: "Encuadra la etiqueta o el código.",
    s2: "Entiende", s2b: "Te mostramos lo importante sin jerga.",
    s3: "Decide", s3b: "Elige con confianza qué comes.",
    demo: "Prueba un ejemplo",
    demoSub: "Toca una tarjeta para ver cómo funciona.",
    safe: "Información educativa, no sustituye consejo médico.",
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

      <main style={{ minHeight: "100dvh", background: "#0a1f1a", padding: "env(safe-area-inset-top) 16px 32px" }}>
        <div style={{ maxWidth: 720, margin: "0px auto" }}>

          {/* Hero */}
          <motion.section
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            style={{ textAlign: "center", padding: "24px 16px 32px" }}
          >
            <motion.div
              initial={{ scale: 0.86, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.1, type: "spring", stiffness: 180, damping: 20 }}
              style={{ width: "100%", maxWidth: 260, margin: "0px auto 6px" }}
            >
              <LeafScene3D height={190} />
            </motion.div>

            <motion.h1
              className="pls-display"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2, duration: 0.4 }}
              style={{
                fontSize: "clamp(32px, 8vw, 48px)",
                fontWeight: 750,
                color: "#f8fffb",
                marginBottom: 12,
              }}
            >
              {copy.hello}
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3, duration: 0.4 }}
              style={{ fontSize: 17, lineHeight: 1.7, color: "#c4e4d8", maxWidth: 520, margin: "0px auto 28px" }}
            >
              {copy.sub}
            </motion.p>

            {/* Primary CTAs */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4, duration: 0.4 }}
              style={{ display: "flex", flexDirection: "column", gap: 12, alignItems: "center", maxWidth: 320, margin: "0px auto" }}
            >
              <Button
                variant="primary"
                size="lg"
                fullWidth
                onClick={() => onOpenCamera(null)}
                disabled={busy}
                leftIcon={<Camera size={22} strokeWidth={2} />}
              >
                {copy.scan}
              </Button>
              <Button
                variant="secondary"
                size="lg"
                fullWidth
                onClick={openPicker}
                disabled={busy}
                leftIcon={<ImageUp size={22} strokeWidth={2} />}
              >
                {copy.upload}
              </Button>
            </motion.div>

            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.5, duration: 0.4 }}
              style={{ marginTop: 16, fontSize: 13, color: "#8ab9a8" }}
            >
              {copy.tip}
            </motion.p>

            {healthError && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                style={{
                  marginTop: 20, padding: "16px 20px", borderRadius: 16,
                  background: "rgba(255,191,61,0.14)", border: "1px solid #ffbf3d",
                  color: "#ffbf3d", textAlign: "left", display: "flex", alignItems: "center", gap: 12,
                }}
              >
                <span style={{ flex: 1, fontSize: 13, lineHeight: 1.6 }}>Sin conexión. Revisa tu red.</span>
                <Button variant="ghost" size="sm" onClick={onRetryHealth}>Reintentar</Button>
              </motion.div>
            )}
          </motion.section>

          {/* Guía en una línea (ágil, sin pilas de tarjetas) */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              marginTop: 2,
              fontSize: 12.5,
              fontWeight: 600,
              color: "#8ab9a8",
            }}
          >
            <span>Apunta</span>
            <span aria-hidden="true" style={{ color: "#5eff94" }}>·</span>
            <span>Entiende</span>
            <span aria-hidden="true" style={{ color: "#5eff94" }}>·</span>
            <span>Decide</span>
          </div>

          {/* Demo cards */}
          <motion.section
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.8, duration: 0.5 }}
            style={{ marginTop: 32 }}
          >
            <div style={{ textAlign: "center", marginBottom: 20 }}>
              <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: "#8ab9a8" }}>{copy.demo}</span>
              <h2 style={{ marginTop: 8, fontSize: "clamp(24px,5vw,32px)", fontWeight: 700, color: "#f8fffb" }}>{copy.demoSub}</h2>
              <p style={{ marginTop: 8, color: "#8ab9a8", fontSize: 14 }}>Sin cámara. Toca y explora.</p>
            </div>

            <div className="pls-demo">
              {DEMO_FIXTURES.map((fixture, idx) => {
                const score = idx === 0 ? 100 : 49;
                const good = idx === 0;
                return (
                  <motion.button
                    key={fixture.id}
                    disabled={busy}
                    onClick={() => onDemo(fixture.id)}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.9 + idx * 0.1, type: "spring", stiffness: 200, damping: 20 }}
                    whileTap={{ scale: 0.98 }}
                    className="pls-glass"
                    style={{
                      display: "flex", flexDirection: "column", justifyContent: "space-between",
                      minHeight: 196, padding: 18, borderRadius: 24,
                      textAlign: "left", cursor: busy ? "not-allowed" : "pointer",
                      opacity: busy ? 0.6 : 1,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                      <div>
                        <Chip variant={good ? "success" : "warning"} size="md">
                          {good ? "Buena opción" : "Revisar ingredientes"}
                        </Chip>
                        <h3 style={{ marginTop: 12, fontSize: 22, fontWeight: 700, lineHeight: 1.2, color: "#f8fffb" }}>
                          {fixture.title.es}
                        </h3>
                      </div>
                      <div style={{
                        width: 64, height: 64, borderRadius: 16, flexShrink: 0,
                        display: "flex", alignItems: "center", justifyContent: "center",
                        background: good ? "rgba(66,245,138,0.16)" : "rgba(255,191,61,0.16)",
                        border: `1px solid ${good ? "#42f58a" : "#ffbf3d"}`,
                        color: good ? "#42f58a" : "#ffbf3d",
                        fontSize: 24, fontWeight: 700,
                      }}>
                        <span style={{ fontVariantNumeric: "tabular-nums" }}>{score}</span>
                      </div>
                    </div>
                    <div style={{ marginTop: "auto", paddingTop: 16, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <p style={{ fontSize: 13, lineHeight: 1.6, color: "#c4e4d8", maxWidth: "70%" }}>
                        {fixture.subtitle.es}
                      </p>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, color: "#5eff94" }}>
                        Ver <ArrowRight size={14} strokeWidth={2} />
                      </span>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </motion.section>

          {/* Footer */}
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.2 }}
            style={{ marginTop: 40, paddingTop: 20, borderTop: "1px solid rgba(248,255,251,0.08)", fontSize: 12, lineHeight: 1.7, color: "#8ab9a8", textAlign: "center" }}
          >
            {copy.safe}
          </motion.p>

        </div>
      </main>
    </>
  );
}

export default HomeView;