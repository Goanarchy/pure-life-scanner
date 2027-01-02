"use client";

import { Moon, Sun } from "lucide-react";
import { usePrefs } from "@/components/providers";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" style={{ width: 32, height: 32, flexShrink: 0 }}>
      <defs>
        <linearGradient id="pls-logo-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#123a30" />
          <stop offset="1" stopColor="#071b16" />
        </linearGradient>
        <linearGradient id="pls-logo-leaf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6dff9f" />
          <stop offset="1" stopColor="#26cc74" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="10" fill="url(#pls-logo-bg)" stroke="rgba(94,255,148,0.38)" strokeWidth="1" />
      <path d="M16 25 C9.5 21.4 9.2 12.6 15.6 7.6 C22.4 11 23.6 20 16 25 Z" fill="url(#pls-logo-leaf)" />
      <line x1="8" y1="16" x2="24" y2="16" stroke="#e9fff2" strokeWidth="1.5" strokeLinecap="round" opacity="0.9" />
    </svg>
  );
}

interface HeaderProps {
  onHome?: () => void;
  status?: "live" | "demo" | "offline";
  subtitle?: string;
}

export function Header({ onHome, status = "demo", subtitle }: HeaderProps) {
  const { lang, setLang, theme, setTheme, t } = usePrefs();
  const isEs = lang === "es";

  const statusMeta = {
    live: { color: "var(--botanical)", label: isEs ? "IA activa" : "AI live" },
    demo: { color: "var(--amber)", label: isEs ? "Modo demo" : "Demo mode" },
    offline: { color: "var(--crimson)", label: isEs ? "Sin red" : "Offline" },
  }[status];

  return (
    <header
      style={{
        position: "sticky",
        top: 0,
        zIndex: 40,
        background: "var(--bg-elev)",
        borderBottom: "1px solid var(--stroke)",
      }}
    >
      <div
        style={{
          maxWidth: 820,
          margin: "0 auto",
          height: 60,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 16px",
          gap: 10,
        }}
      >
        <button
          type="button"
          onClick={() => onHome?.()}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            background: "transparent",
            border: "none",
            padding: 0,
            cursor: "pointer",
            textAlign: "left",
          }}
        >
          <LogoMark />
          <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.15 }}>
            <span className="pls-display" style={{ fontSize: 16.5, fontWeight: 780, color: "var(--ink)", letterSpacing: "-0.02em" }}>
              Pure Life
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10.5, fontWeight: 600, color: "var(--ink-faint)" }}>
              <span style={{ width: 6, height: 6, borderRadius: 9999, background: statusMeta.color, display: "inline-block" }} />
              {subtitle ?? statusMeta.label}
            </span>
          </div>
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div
            role="group"
            aria-label={t("a11y.langToggle")}
            style={{
              display: "flex",
              alignItems: "center",
              border: "1px solid var(--stroke)",
              borderRadius: 10,
              background: "var(--glass)",
              padding: 3,
            }}
          >
            {(["es", "en"] as const).map((code) => {
              const active = lang === code;
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLang(code)}
                  style={{
                    minHeight: 28,
                    minWidth: 34,
                    borderRadius: 7,
                    padding: "0 8px",
                    fontSize: 10,
                    fontWeight: 750,
                    letterSpacing: "0.05em",
                    background: active ? "var(--ink)" : "transparent",
                    color: active ? "var(--bg)" : "var(--ink-muted)",
                    border: "none",
                    cursor: "pointer",
                  }}
                >
                  {code.toUpperCase()}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setTheme(theme === "dark" ? "ivory" : "dark")}
            aria-label={t("a11y.themeToggle")}
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              border: "1px solid var(--stroke)",
              background: "var(--glass)",
              color: "var(--ink-muted)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            {theme === "dark" ? <Sun size={16} strokeWidth={2} /> : <Moon size={16} strokeWidth={2} />}
          </button>
        </div>
      </div>
    </header>
  );
}

export default Header;
