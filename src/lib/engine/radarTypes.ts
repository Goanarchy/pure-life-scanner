import type { Bi } from "./lexicon";

export type RadarCategory = "recall" | "ban" | "restriction" | "lab_test" | "study" | "lawsuit" | "news";
export type RadarSentiment = "positive" | "neutral" | "negative" | "mixed";

export interface RadarText {
  title: string;
  summary: string;
  deepDive: string;
}

/**
 * Ítem de Radar ya normalizado por el servidor.
 * - `curated: true` solo para restricciones del glosario vinculadas a un ingrediente presente
 *   (son las únicas que penalizan como RAD_BAN).
 * - `matchLevel` solo aplica a recalls.
 */
export interface RawRadarItem {
  category: RadarCategory;
  sentiment: RadarSentiment;
  date: string;
  sourceName: string;
  sourceUrl: string;
  matchLevel?: "confirmed" | "possible" | "not_applicable";
  curated?: boolean;
  text: Record<"es" | "en", RadarText>;
}

export interface RadarRunMeta {
  lastCheckedAt: string;
  /** 1 = todas las consultas ok; 0.5 = parcial o solo fuentes públicas; 0 = falló. */
  factor: 0 | 0.5 | 1;
  webConfigured: boolean;
  webOk: boolean;
  openFdaOk: boolean;
  demo: boolean;
  notes: Bi[];
}
