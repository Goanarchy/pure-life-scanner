"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Package } from "lucide-react";

/**
 * Open Food Facts sirve miniaturas (…/front_es.400.jpg). Pedimos la versión
 * grande cuando la URL lo permite; si el formato no coincide, se deja igual.
 */
function upgradeImageUrl(src: string): string {
  return src.replace(/\.(\d{2,4})(\.(jpe?g|png|webp))$/i, (_match, size: string, ext: string) => {
    const n = Number(size);
    return Number.isFinite(n) && n > 0 && n < 800 ? `.full${ext}` : `.${size}${ext}`;
  });
}

interface ProductImageProps {
  src?: string | null;
  brandLogoUrl?: string | null;
  alt: string;
  /** Inicial de respaldo cuando no hay imagen ni logo de marca. */
  fallbackLetter?: string;
  size?: number;
  radius?: number;
}

/**
 * ProductImage v2 — Muestra:
 *  1. Foto de producto en alta resolución (OFF upgraded / UPCitemdb) + insignia flotante del logo oficial de marca.
 *  2. Si no hay foto de producto pero sí logo de marca (Wikimedia SVG/PNG o icono de dominio), lo muestra centrado.
 *  3. Respaldo tipográfico premium si ninguna fuente devolvió imagen.
 */
export function ProductImage({
  src,
  brandLogoUrl,
  alt,
  fallbackLetter = "?",
  size = 96,
  radius = 22,
}: ProductImageProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [logoLoaded, setLogoLoaded] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [useOriginalOff, setUseOriginalOff] = useState(false);

  const showPhoto = Boolean(src) && !failed;
  const showLogo = Boolean(brandLogoUrl) && !logoFailed;
  const activeSrc = src ? (useOriginalOff ? src : upgradeImageUrl(src)) : "";

  const lightFrame = showPhoto || showLogo;

  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <div
        style={{
          position: "relative",
          width: size,
          height: size,
          borderRadius: radius,
          padding: showPhoto ? Math.round(size * 0.08) : showLogo ? Math.round(size * 0.14) : Math.round(size * 0.08),
          background: lightFrame
            ? "linear-gradient(155deg, #ffffff 0%, #eef3f1 100%)"
            : "linear-gradient(150deg, var(--surface-2) 0%, var(--bg-elev) 100%)",
          border: lightFrame ? "1px solid rgba(17,24,22,0.08)" : "1px solid var(--stroke-strong)",
          boxShadow:
            "inset 0 1px 0 rgba(255,255,255,0.45), 0 4px 12px rgba(0,0,0,0.22), 0 16px 32px -18px rgba(0,0,0,0.55)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        {showPhoto ? (
          <>
            {!loaded && <div className="pls-skeleton" style={{ position: "absolute", inset: 0, borderRadius: radius - 2 }} />}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeSrc}
              alt={alt}
              loading="lazy"
              decoding="async"
              onLoad={() => setLoaded(true)}
              onError={() => {
                if (!useOriginalOff && src && activeSrc !== src) {
                  setUseOriginalOff(true);
                } else {
                  setFailed(true);
                }
              }}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                objectPosition: "center",
                opacity: loaded ? 1 : 0,
                transition: "opacity 220ms ease",
                filter: "drop-shadow(0 2px 6px rgba(0,0,0,0.12))",
              }}
            />
          </>
        ) : showLogo ? (
          <>
            {!logoLoaded && <div className="pls-skeleton" style={{ position: "absolute", inset: 0, borderRadius: radius - 2 }} />}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={brandLogoUrl ?? ""}
              alt={alt}
              loading="lazy"
              decoding="async"
              onLoad={() => setLogoLoaded(true)}
              onError={() => setLogoFailed(true)}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                objectPosition: "center",
                opacity: logoLoaded ? 1 : 0,
                transition: "opacity 220ms ease",
              }}
            />
          </>
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              borderRadius: radius - 6,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 3,
              background:
                "radial-gradient(circle at 28% 18%, var(--accent-soft), transparent 60%), radial-gradient(circle at 78% 82%, var(--cyan-soft), transparent 60%)",
              border: "1px dashed var(--stroke-strong)",
            }}
          >
            <span
              className="pls-display"
              style={{
                fontSize: Math.round(size * 0.34),
                fontWeight: 800,
                lineHeight: 1,
                color: "var(--accent)",
                letterSpacing: "-0.02em",
              }}
            >
              {fallbackLetter}
            </span>
            {size >= 84 && (
              <Package size={Math.round(size * 0.15)} strokeWidth={1.8} style={{ color: "var(--ink-faint)" }} />
            )}
          </div>
        )}
      </div>

      {/* Insignia flotante del logo oficial de marca cuando también hay foto de producto */}
      {showPhoto && showLogo && (
        <div
          title={alt}
          style={{
            position: "absolute",
            right: -6,
            bottom: -6,
            width: Math.max(30, Math.round(size * 0.34)),
            height: Math.max(30, Math.round(size * 0.34)),
            borderRadius: 9999,
            background: "#ffffff",
            border: "2px solid var(--bg-elev)",
            boxShadow: "0 4px 12px rgba(0,0,0,0.35)",
            padding: 4,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={brandLogoUrl ?? ""}
            alt=""
            onError={() => setLogoFailed(true)}
            style={{ width: "100%", height: "100%", objectFit: "contain" }}
          />
        </div>
      )}
    </div>
  );
}

/** Variante con entrada animada para el encabezado del resultado. */
export function ProductImageAnimated(props: ProductImageProps) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 240, damping: 22 }}
    >
      <ProductImage {...props} />
    </motion.div>
  );
}

export default ProductImage;
