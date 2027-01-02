"use client";

import { motion } from "motion/react";
import { Home, ShoppingBasket, History, User, ScanLine } from "lucide-react";

export type NavKey = "home" | "cart" | "history" | "profile";

interface BottomNavProps {
  active: NavKey;
  onNavigate: (tab: NavKey) => void;
  onScan: () => void;
  cartCount?: number;
  historyCount?: number;
  lang?: "es" | "en";
}

/**
 * Dock inferior nativo de 5 ranuras:
 * Inicio · Carrito · [Escanear FAB] · Historial · Perfil
 * Adaptable a tema oscuro (emerald obsidian) y claro (ivory).
 */
export function BottomNav({
  active,
  onNavigate,
  onScan,
  cartCount = 0,
  historyCount = 0,
  lang = "es",
}: BottomNavProps) {
  const es = lang === "es";

  const slot = (on: boolean): React.CSSProperties => ({
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    flex: 1,
    minWidth: 0,
    padding: "8px 2px 6px",
    border: "none",
    background: "transparent",
    color: on ? "var(--accent)" : "var(--ink-faint)",
    fontSize: 10,
    fontWeight: on ? 750 : 600,
    letterSpacing: "0.02em",
    cursor: "pointer",
    position: "relative",
    transition: "color 160ms ease",
  });

  const badge = (count: number, highlight = false) =>
    count > 0 ? (
      <span
        style={{
          position: "absolute",
          top: 3,
          right: "18%",
          minWidth: 16,
          height: 16,
          borderRadius: 9999,
          background: highlight ? "var(--amber)" : "var(--accent)",
          color: "#062014",
          fontSize: 9,
          fontWeight: 800,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 4px",
          fontVariantNumeric: "tabular-nums",
          boxShadow: "0 2px 6px rgba(0,0,0,0.28)",
        }}
      >
        {count > 9 ? "9+" : count}
      </span>
    ) : null;

  const activeBar = (on: boolean) =>
    on ? (
      <motion.span
        layoutId="pls-nav-indicator"
        transition={{ type: "spring", stiffness: 380, damping: 30 }}
        style={{
          position: "absolute",
          top: 0,
          width: 24,
          height: 3,
          borderRadius: 9999,
          background: "var(--accent)",
        }}
      />
    ) : null;

  return (
    <nav
      aria-label={es ? "Navegación principal" : "Main navigation"}
      style={{
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 70,
        display: "flex",
        alignItems: "stretch",
        justifyContent: "space-between",
        paddingTop: 4,
        paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 6px)",
        paddingLeft: 8,
        paddingRight: 8,
        background: "var(--bg-elev)",
        borderTop: "1px solid var(--stroke)",
        boxShadow: "0 -10px 30px -18px rgba(0,0,0,0.55)",
      }}
    >
      <button type="button" onClick={() => onNavigate("home")} style={slot(active === "home")} aria-current={active === "home" ? "page" : undefined}>
        {activeBar(active === "home")}
        <Home size={20} strokeWidth={active === "home" ? 2.4 : 1.9} />
        <span>{es ? "Inicio" : "Home"}</span>
      </button>

      <button type="button" onClick={() => onNavigate("cart")} style={slot(active === "cart")} aria-current={active === "cart" ? "page" : undefined}>
        {activeBar(active === "cart")}
        <ShoppingBasket size={20} strokeWidth={active === "cart" ? 2.4 : 1.9} />
        {badge(cartCount, true)}
        <span>{es ? "Carrito" : "Cart"}</span>
      </button>

      {/* Botón óptico central de escaneo: wrapper estático centra, motion.button solo escala */}
      <div style={{ width: 76, flexShrink: 0, position: "relative" }}>
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: -24,
            transform: "translateX(-50%)",
            width: 60,
            height: 60,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <motion.button
            type="button"
            onClick={onScan}
            whileTap={{ scale: 0.92 }}
            transition={{ type: "spring", stiffness: 520, damping: 28 }}
            aria-label={es ? "Escanear producto" : "Scan product"}
            style={{
              width: 60,
              height: 60,
              borderRadius: 20,
              border: "3px solid var(--bg)",
              background: "linear-gradient(135deg, #6dff9f 0%, #24c971 100%)",
              boxShadow: "0 12px 26px -10px rgba(66,245,138,0.68), inset 0 1px 0 rgba(255,255,255,0.55)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#05230f",
              cursor: "pointer",
              touchAction: "manipulation",
              padding: 0,
            }}
          >
            <ScanLine size={26} strokeWidth={2.5} />
          </motion.button>
        </div>
      </div>

      <button type="button" onClick={() => onNavigate("history")} style={slot(active === "history")} aria-current={active === "history" ? "page" : undefined}>
        {activeBar(active === "history")}
        <History size={20} strokeWidth={active === "history" ? 2.4 : 1.9} />
        {badge(historyCount)}
        <span>{es ? "Historial" : "History"}</span>
      </button>

      <button type="button" onClick={() => onNavigate("profile")} style={slot(active === "profile")} aria-current={active === "profile" ? "page" : undefined}>
        {activeBar(active === "profile")}
        <User size={20} strokeWidth={active === "profile" ? 2.4 : 1.9} />
        <span>{es ? "Perfil" : "Profile"}</span>
      </button>
    </nav>
  );
}

export default BottomNav;
