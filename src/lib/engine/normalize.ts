import { LEXICON, RATING_PRIORITY, type LexiconEntry } from "./lexicon";

/**
 * Normaliza texto de etiqueta para comparar ingredientes:
 * minúsculas, sin acentos, "E-171"/"INS 171" -> "e171", sin puntuación.
 * Exportada para tests y para el glosario.
 */
export function normalizeText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\b(?:e|ins)\s*-?\s*(\d{3}[a-z]?)\b/g, "e$1")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Extrae códigos E/INS de un texto (para flags y evidencia).
 * "E-171" -> "E171"; "INS 330" -> "E330".
 */
export function extractECodes(input: string): string[] {
  const found = new Set<string>();
  const re = /\b(?:e|ins)\s*-?\s*(\d{3}[a-z]?)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input)) !== null) found.add(`E${m[1].toUpperCase()}`);
  return [...found];
}

export interface LexiconMatch {
  entry: LexiconEntry | null;
  normalizedText: string;
  matchedPattern: string | null;
}

/**
 * Empareja un ingrediente crudo con lexicon@1.0.
 * - Coincidencia por palabra/frase completa sobre texto normalizado.
 * - Si hay varias entradas, gana la de mayor severidad (harmful > caution > beneficial > neutral).
 * - Sin coincidencia -> null (el motor lo clasifica como neutral "no clasificado").
 */
export function matchLexicon(rawName: string): LexiconMatch {
  const normalizedText = normalizeText(rawName);
  const padded = ` ${normalizedText} `;
  let best: { entry: LexiconEntry; pattern: string } | null = null;

  for (const entry of LEXICON) {
    for (const pattern of entry.patterns) {
      const np = normalizeText(pattern);
      if (!np) continue;
      if (padded.includes(` ${np} `)) {
        if (!best || RATING_PRIORITY[entry.rating] > RATING_PRIORITY[best.entry.rating]) {
          best = { entry, pattern };
        }
        break;
      }
    }
  }

  return {
    entry: best?.entry ?? null,
    normalizedText,
    matchedPattern: best?.pattern ?? null,
  };
}

/** Limpia espacios de un nombre crudo sin alterar su contenido. */
export function tidyRawName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}
