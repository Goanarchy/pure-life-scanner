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
    return Number.isFinite(n) && n > 0 && n < 800 ? `.800${ext}` : `.${size}${ext}`;
  });
}

interface ProductImageProps {
  src?: string | null;
  alt: string;
  /** Inicial de respaldo cuando no hay imagen o falla la carga. */
  fallbackLetter?: string;
  size?: number;
  radius?: number;
}

/**
 * Tarjeta de imagen de producto: fondo blanco con sombra propia (para que el
 * recorte venga de Internet se vea como etiqueta, no como un hueco suelto),
 * esqueleto mientras carga y respaldo elegante si no hay imagen.
 */
export function ProductImage({
  src,
  alt,
  fallbackLetter = "?",
  size = 96,
  radius = 20,
}: ProductImageProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src) && !failed;

  return (
    <div
      style={{
        position: "relative",
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: radius,
        padding: Math.round(size * 0.09),
        background: showImage
          ? "linear-gradient(160deg, #ffffff 0%, #eef4f1 100%)"
          : "linear-gradient(150deg, #1d4d40 0%, #123128 100%)",
        border: "1px solid rgba(248,255,251,0.14)",
        boxShadow:
          "inset 0 1px 0 rgba(255,255,255,0.35), 0 2px 6px rgba(0,0,0,0.3), 0 16px 34px -18px rgba(0,0,0,0.7)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {showImage ? (
        <>
          {!loaded && <div className="pls-skeleton" style={{ position: "absolute", inset: 0, borderRadius: radius - 2 }} />}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src ? upgradeImageUrl(src) : ""}
            alt={alt}
            loading="lazy"
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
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
      ) : (
        <div
          style={{
            width: "100%",
            height: "100%",
            borderRadius: radius - 4,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 2,
            background:
              "radial-gradient(circle at 28% 18%, rgba(94,255,148,0.30), transparent 55%), radial-gradient(circle at 78% 82%, rgba(61,214,255,0.18), transparent 55%)",
            border: "1px dashed rgba(94,255,148,0.35)",
          }}
        >
          <span
            style={{
              fontSize: Math.round(size * 0.34),
              fontWeight: 800,
              lineHeight: 1,
              color: "#5eff94",
              letterSpacing: "-0.02em",
            }}
          >
            {fallbackLetter}
          </span>
          {size >= 88 && (
            <Package size={Math.round(size * 0.16)} strokeWidth={1.8} style={{ color: "rgba(94,255,148,0.55)" }} />
          )}
        </div>
      )}
    </div>
  );
}

/** Variante con entrada animada para el encabezado del resultado. */
export function ProductImageAnimated(props: ProductImageProps) {
  return (
    <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 240, damping: 22 }}>
      <ProductImage {...props} />
    </motion.div>
  );
}

export default ProductImage;
