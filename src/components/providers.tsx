"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { DICTIONARIES, interpolate, type DictKey, type Locale } from "@/lib/i18n/dictionary";

export type Theme = "dark" | "ivory";

interface PrefsContextValue {
  lang: Locale;
  setLang: (lang: Locale) => void;
  toggleLang: () => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  t: (key: DictKey, vars?: Record<string, string | number>) => string;
}

const PrefsContext = createContext<PrefsContextValue | null>(null);

const LANG_KEY = "pls.lang";
const THEME_KEY = "pls.theme";

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Locale>("es");
  const [theme, setThemeState] = useState<Theme>("dark");

  // Sincroniza con lo que el script anti-flash dejó en <html>.
  useEffect(() => {
    try {
      const storedLang = localStorage.getItem(LANG_KEY);
      if (storedLang === "es" || storedLang === "en") setLangState(storedLang);
      const storedTheme = localStorage.getItem(THEME_KEY);
      if (storedTheme === "dark" || storedTheme === "ivory") setThemeState(storedTheme);
    } catch {
      // almacenamiento no disponible
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "ivory" ? "#F7F6F2" : "#0a1f1a");
  }, [theme]);

  // Registra el Service Worker para shell offline e instalación PWA standalone.
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    };
    if (document.readyState === "complete") register();
    else {
      window.addEventListener("load", register, { once: true });
      return () => window.removeEventListener("load", register);
    }
  }, []);

  const setLang = useCallback((next: Locale) => setLangState(next), []);
  const toggleLang = useCallback(() => setLangState((prev) => (prev === "es" ? "en" : "es")), []);
  const setTheme = useCallback((next: Theme) => setThemeState(next), []);
  const toggleTheme = useCallback(() => setThemeState((prev) => (prev === "dark" ? "ivory" : "dark")), []);

  const value = useMemo<PrefsContextValue>(
    () => ({
      lang,
      setLang,
      toggleLang,
      theme,
      setTheme,
      toggleTheme,
      t: (key, vars) => interpolate(DICTIONARIES[lang][key] ?? key, vars),
    }),
    [lang, setLang, toggleLang, theme, setTheme, toggleTheme],
  );

  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs(): PrefsContextValue {
  const ctx = useContext(PrefsContext);
  if (!ctx) throw new Error("usePrefs must be used inside PrefsProvider");
  return ctx;
}
