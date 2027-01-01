"use client";

import { History, Moon, Sun, User } from "lucide-react";
import { usePrefs } from "@/components/providers";
import { Button } from "./UI";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" style={{ width: 32, height: 32, flexShrink: 0 }}>
      <defs>
        <linearGradient id="pls-logo-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0f2a24" />
          <stop offset="1" stopColor="#0a1f1a" />
        </linearGradient>
        <linearGradient id="pls-logo-leaf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5eff94" />
          <stop offset="1" stopColor="#42f58a" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9.5" fill="url(#pls-logo-bg)" stroke="rgba(94,255,148,0.3)" strokeWidth="1" />
      <path d="M16 25 C9.5 21.4 9.2 12.6 15.6 7.6 C22.4 11 23.6 20 16 25 Z" fill="url(#pls-logo-leaf)" transform="rotate(20 16 16)" />
      <path d="M16 25 C9.5 21.4 9.2 12.6 15.6 7.6" fill="none" stroke="#0a1f1a" strokeOpacity="0.4" strokeWidth="0.8" transform="rotate(20 16 16)" />
      <path d="M16 12.4 L16 20.2 M13.6 15.4 L16 17.4 L18.4 15.4" fill="none" stroke="#0a1f1a" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" transform="rotate(20 16 16)" />
    </svg>
  );
}

export function Header({ onHome, onOpenHistory, onOpenProfile, historyCount = 0 }: { onHome?: () => void; onOpenHistory: () => void; onOpenProfile: () => void; historyCount?: number }) {
  const { lang, setLang, theme, setTheme, t } = usePrefs();
  const isEs = lang === "es";

  return (
    <header style={{
      position: "sticky", top: 0, zIndex: 40,
      background: "#0a1f1a",
      borderBottom: "1px solid rgba(248,255,251,0.12)",
    }}>
      <div style={{
        maxWidth: 1180, margin: "0px auto", height: 68,
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "0px 16px", gap: 12,
      }}>
        <Button variant="ghost" size="sm" onClick={() => onHome?.() || window.scrollTo({ top: 0, behavior: "smooth" })} style={{ padding: 0, gap: 10 }}>
          <LogoMark />
          <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.1 }}>
            <span className="pls-display" style={{ fontSize: 17, fontWeight: 750, color: "#f8fffb" }}>Pure Life</span>
            <span style={{ fontSize: 9, fontWeight: 500, letterSpacing: "0.06em", color: "#8ab9a8" }}>{isEs ? "Escáner de productos" : "Product scanner"}</span>
          </div>
        </Button>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div role="group" aria-label={t("a11y.langToggle")} style={{ display: "flex", alignItems: "center", border: "1px solid rgba(248,255,251,0.14)", borderRadius: 10, background: "rgba(255,255,255,0.04)", padding: 4 }}>
            {(["es", "en"] as const).map((code) => {
              const active = lang === code;
              return (
                <button key={code} type="button" aria-pressed={active} onClick={() => setLang(code)} style={{
                  minHeight: 32, minWidth: 40, borderRadius: 8, padding: "0px 10px",
                  fontSize: 9, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase",
                  background: active ? "#f8fffb" : "transparent",
                  color: active ? "#0a1f1a" : "#c4e4d8",
                  border: "none", cursor: "pointer",
                  transition: "background 150ms, color 150ms, transform 150ms",
                }}>
                  {code.toUpperCase()}
                </button>
              );
            })}
          </div>

          <Button variant="ghost" size="sm" onClick={onOpenProfile} aria-label={t("a11y.profile")}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/>
              <circle cx="12" cy="7" r="4"/>
            </svg>
          </Button>

          <Button variant="ghost" size="sm" onClick={() => setTheme(theme === "dark" ? "ivory" : "dark")} aria-label={t("a11y.themeToggle")} aria-pressed={theme === "dark"}>
            {theme === "dark" ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="4"/>
                <path d="M12 2v2M12 20v2M4.93 4.93 6.34 6.34M17.66 17.66 19.07 19.07M2 12h2M20 12h2M6.34 17.66 4.93 19.07M19.07 4.93 17.66 6.34"/>
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>
                <path d="M12 3v2M12 19v2M4.22 4.22 5.64 5.64M18.36 18.36 19.78 19.78M2 12h2M20 12h2M5.64 18.36 4.22 19.78M19.78 5.64 18.36 4.22"/>
              </svg>
            )}
          </Button>
        </div>
      </div>
    </header>
  );
}

export default Header;