import type { RawRadarItem } from "@/lib/engine/radarTypes";
import { normalizeText } from "@/lib/engine/normalize";

/**
 * Recalls oficiales de alimentos de la FDA (openFDA enforcement).
 * Documentación: https://open.fda.gov/apis/food/enforcement/ · clave opcional: https://open.fda.gov/apis/authentication/
 * La API key (OPENFDA_API_KEY) solo se añade a la petición de red: nunca se
 * incluye en la URL de fuente que se muestra en el Radar.
 * La coincidencia se declara "confirmed" SOLO si el código de barras, lote, planta o fechas
 * visibles aparecen en el registro oficial (code_info); si no, "possible".
 */

export interface OpenFdaContext {
  brand: string | null;
  name: string | null;
  barcodes: string[];
  lots: string[];
  plantCodes: string[];
  packDates: string[];
  bestByDates: string[];
}

export interface OpenFdaResult {
  ok: boolean;
  items: RawRadarItem[];
}

interface EnforcementRecord {
  recall_number?: string;
  recalling_firm?: string;
  product_description?: string;
  reason_for_recall?: string;
  classification?: string;
  status?: string;
  report_date?: string;
  voluntary_mandated?: string;
  distribution_pattern?: string;
  code_info?: string;
  product_quantity?: string;
  center_classification_date?: string;
}

const STOPWORDS = new Set([
  "the", "and", "with", "from", "that", "this", "your", "our", "for", "per", "con", "para", "por", "los", "las", "una", "unos", "unas", "del", "que",
  "organic", "organico", "organica", "natural", "gluten", "free", "sin", "whole", "grain", "grano", "entero", "integral", "original", "classic", "classico",
  "style", "estilo", "flavor", "flavour", "sabor", "aroma", "product", "producto", "food", "foods", "alimento", "alimentos", "brand", "marca",
  "bar", "bars", "barrita", "barritas", "snack", "snacks", "energy", "energetica", "energetico", "drink", "bebida", "powder", "polvo", "mix", "mezcla",
  "extra", "pure", "puro", "pura", "fresh", "fresco", "fresca", "light", "zero", "cero", "sugar", "azucar", "sweet", "dulce", "salted", "salado",
  "milk", "leche", "dark", "oscuro", "black", "negro", "white", "blanco", "red", "rojo", "green", "verde", "plus", "gold", "golden", "premium",
  "new", "nuevo", "nueva", "best", "mejor", "only", "solo", "sola", "more", "mas", "less", "menos", "low", "bajo", "baja", "high", "alto", "alta",
  "about", "over", "under", "each", "pack", "paquete", "count", "size", "net", "contenido", "neto", "andina", "andes",
]);

function tokenizeForMatch(text: string | null | undefined): string[] {
  if (!text) return [];
  return [...new Set(normalizeText(text).split(" ").filter((t) => t.length >= 4 && !STOPWORDS.has(t) && !/^\d+$/.test(t)))];
}

function alnumLower(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function isoFromFdaDate(raw: string | undefined): string | null {
  if (!raw) return null;
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function trunc(s: string | undefined, max: number): string {
  if (!s) return "";
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

/** Extrae códigos de lote, planta y fechas del code_info de FDA. */
function parseCodeInfo(codeInfo: string): { lotCodes: string[]; plantCodes: string[]; packDates: string[]; bestByDates: string[] } {
  const lotCodes: string[] = [];
  const plantCodes: string[] = [];
  const packDates: string[] = [];
  const bestByDates: string[] = [];

  // Patrones comunes en code_info: "Lot 12345", "LOT: 12345", "Plant 1234", "EST 1234", "Best By 01/15/2025", "Packed 01/15/2025"
  const lotMatches = codeInfo.matchAll(/(?:lot|lote)[\s:#]*([A-Z0-9\-]+)/gi);
  for (const m of lotMatches) lotCodes.push(alnumLower(m[1]));

  const plantMatches = codeInfo.matchAll(/(?:plant|planta|est|establishment)[\s:#]*([A-Z0-9\-]+)/gi);
  for (const m of plantMatches) plantCodes.push(alnumLower(m[1]));

  // Fechas en formatos comunes: MM/DD/YYYY, DD/MM/YYYY, YYYY-MM-DD, YYYYMMDD
  const dateMatches = codeInfo.matchAll(/(?:best.?by|use.?by|exp|expiration|packed|pack.?date|production)[\s:#]*([0-9]{1,2}[\/\-][0-9]{1,2}[\/\-][0-9]{2,4}|[0-9]{4}[\/\-][0-9]{2}[\/\-][0-9]{2}|[0-9]{8})/gi);
  for (const m of dateMatches) {
    const raw = m[1].replace(/\//g, "-");
    // Intentar parsear a ISO
    const iso = parseFlexibleDate(raw);
    if (iso) {
      if (/best.?by|use.?by|exp|expiration/i.test(m[0])) bestByDates.push(iso);
      else packDates.push(iso);
    }
  }

  return { lotCodes: [...new Set(lotCodes)], plantCodes: [...new Set(plantCodes)], packDates: [...new Set(packDates)], bestByDates: [...new Set(bestByDates)] };
}

function parseFlexibleDate(raw: string): string | null {
  // MM-DD-YYYY o DD-MM-YYYY
  const m1 = raw.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (m1) {
    const [_, a, b, y] = m1;
    // Heurística: si a > 12, es DD-MM-YYYY
    const month = parseInt(a, 10) > 12 ? b : a;
    const day = parseInt(a, 10) > 12 ? a : b;
    return `${y}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  // YYYY-MM-DD
  const m2 = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m2) return raw;
  // YYYYMMDD
  const m3 = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m3) return `${m3[1]}-${m3[2]}-${m3[3]}`;
  return null;
}

const tokenCache = new Map<string, { at: number; records: (EnforcementRecord & { _sourceUrl: string })[] }>();
const CACHE_TTL_MS = 60 * 60 * 1000;
const TOKEN_CACHE_MAX = 200;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasWordToken(haystack: string, token: string): boolean {
  return new RegExp(`(?:^|\\s)${escapeRegex(token)}(?:$|\\s)`).test(haystack);
}

function setTokenCache(token: string, records: (EnforcementRecord & { _sourceUrl: string })[]): void {
  const now = Date.now();
  if (tokenCache.size >= TOKEN_CACHE_MAX) {
    for (const [k, v] of tokenCache) {
      if (now - v.at >= CACHE_TTL_MS) tokenCache.delete(k);
    }
    while (tokenCache.size >= TOKEN_CACHE_MAX) {
      const oldest = tokenCache.keys().next().value;
      if (oldest === undefined) break;
      tokenCache.delete(oldest);
    }
  }
  tokenCache.set(token, { at: now, records });
}

/** URL pública de fuente (sin clave) y URL de red (con api_key si existe). Exportada para tests. */
export function buildOpenFdaUrls(token: string, apiKey?: string): { sourceUrl: string; fetchUrl: string } {
  const sourceUrl = `https://api.fda.gov/food/enforcement.json?search=${encodeURIComponent(`product_description:${token}`)}&limit=25`;
  const key = (apiKey ?? "").trim();
  return { sourceUrl, fetchUrl: key ? `${sourceUrl}&api_key=${encodeURIComponent(key)}` : sourceUrl };
}

async function fetchToken(token: string, timeoutMs: number, apiKey?: string): Promise<{ ok: boolean; records: (EnforcementRecord & { _sourceUrl: string })[] }> {
  const cached = tokenCache.get(token);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return { ok: true, records: cached.records };

  const { sourceUrl, fetchUrl } = buildOpenFdaUrls(token, apiKey);
  try {
    const res = await fetch(fetchUrl, {
      headers: { Accept: "application/json", "User-Agent": "PureLifeScanner/1.0 (openFDA enforcement client)" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 404) {
      setTokenCache(token, []);
      return { ok: true, records: [] };
    }
    if (!res.ok) return { ok: false, records: [] };
    const data = (await res.json()) as { results?: EnforcementRecord[] };
    // La fuente mostrada al usuario nunca lleva la api_key.
    const records = (data.results ?? []).map((r) => ({ ...r, _sourceUrl: sourceUrl }));
    setTokenCache(token, records);
    return { ok: true, records };
  } catch {
    return { ok: false, records: [] };
  }
}

export async function fetchOpenFdaRecalls(ctx: OpenFdaContext, timeoutMs: number, apiKey?: string): Promise<OpenFdaResult> {
  const nameTokens = tokenizeForMatch(ctx.name);
  const brandTokens = tokenizeForMatch(ctx.brand);
  if (nameTokens.length === 0) return { ok: true, items: [] };

  const queryTokens = [...nameTokens.slice(0, 2)];
  const results = await Promise.all(queryTokens.map((t) => fetchToken(t, timeoutMs, apiKey)));
  const ok = results.every((r) => r.ok);
  if (!ok && results.every((r) => !r.ok)) return { ok: false, items: [] };

  const merged = new Map<string, EnforcementRecord & { _sourceUrl: string }>();
  for (const r of results) {
    for (const rec of r.records) {
      const key = rec.recall_number ?? JSON.stringify(rec).slice(0, 120);
      if (!merged.has(key)) merged.set(key, rec);
    }
  }

  const barcodes = ctx.barcodes.map((b) => b.replace(/\D/g, "")).filter((b) => b.length >= 8);
  const lots = ctx.lots.map(alnumLower).filter((l) => l.length >= 4);
  const plantCodes = ctx.plantCodes.map(alnumLower).filter((l) => l.length >= 3);
  const packDates = ctx.packDates.filter((d) => d.length >= 8);
  const bestByDates = ctx.bestByDates.filter((d) => d.length >= 8);

  const matched: { item: RawRadarItem; confirmed: boolean; date: string; matchDetails: { barcode: boolean; lot: boolean; plant: boolean; packDate: boolean; bestBy: boolean } }[] = [];
  for (const rec of merged.values()) {
    const status = rec.status ?? "";
    if (/terminated/i.test(status)) continue;
    const description = rec.product_description ?? "";
    const codeInfo = rec.code_info ?? "";
    const haystack = normalizeText(`${description} ${rec.recalling_firm ?? ""} ${rec.reason_for_recall ?? ""}`);
    const haystackCodes = `${haystack} ${alnumLower(codeInfo)}`;

    const nameHits = nameTokens.filter((t) => hasWordToken(haystack, t)).length;
    const brandHits = brandTokens.filter((t) => hasWordToken(haystack, t)).length;
    const barcodeMatch = barcodes.some((b) => haystackCodes.includes(b) || description.replace(/\D/g, "").includes(b));

    // Parsear code_info del registro FDA
    const parsed = parseCodeInfo(codeInfo);

    const lotMatch = lots.some((l) => parsed.lotCodes.includes(l)) || lots.some((l) => alnumLower(codeInfo).includes(l));
    const plantMatch = plantCodes.some((p) => parsed.plantCodes.includes(p));
    const packDateMatch = packDates.some((d) => parsed.packDates.includes(d));
    const bestByMatch = bestByDates.some((d) => parsed.bestByDates.includes(d));

    // Evitar falsos positivos cuando el nombre tiene un solo token genérico (ej. "Granola", "Yogurt")
    const productMatch = nameHits >= 2 || (nameHits >= 1 && brandHits >= 1);
    if (!barcodeMatch && !productMatch) continue;

    // Confirmed: barcode match O (lote Y planta) O (pack_date Y best_by)
    const confirmed = barcodeMatch || (lotMatch && plantMatch) || (packDateMatch && bestByMatch);
    const date = isoFromFdaDate(rec.report_date) ?? isoFromFdaDate(rec.center_classification_date);
    if (!date) continue;
    const cls = rec.classification ?? "not classified";

    const codeSnippet = trunc(codeInfo.replace(/\s+/g, " ").trim(), 420);
    const desc = trunc(description.replace(/\s+/g, " ").trim(), 260);
    const reason = trunc((rec.reason_for_recall ?? "not stated").replace(/\s+/g, " ").trim(), 300);
    const firm = trunc(rec.recalling_firm ?? "unknown firm", 140);
    const dist = trunc((rec.distribution_pattern ?? "not stated").replace(/\s+/g, " ").trim(), 220);
    const explanationEs = confirmed
      ? "El código de barras, lote, planta o fechas visibles en la etiqueta coinciden con el registro oficial: coincidencia confirmada."
      : "La coincidencia se basa en el nombre/marca del producto; el lote/planta/fechas no pudieron confirmarse. Verifica el código de lote con el fabricante o el aviso oficial.";
    const explanationEn = confirmed
      ? "The barcode, lot, plant code or dates visible on the label match the official record: confirmed match."
      : "The match is based on product/brand name; the lot/plant/dates could not be confirmed. Check the lot code against the manufacturer or official notice.";

    matched.push({
      confirmed,
      date,
      matchDetails: { barcode: barcodeMatch, lot: lotMatch, plant: plantMatch, packDate: packDateMatch, bestBy: bestByMatch },
      item: {
        category: "recall",
        sentiment: "negative",
        date,
        sourceName: "openFDA · FDA Enforcement Reports",
        sourceUrl: rec._sourceUrl,
        matchLevel: confirmed ? "confirmed" : "possible",
        curated: false,
        text: {
          es: {
            title: `Retiro FDA · ${cls}: ${trunc(desc, 78)}`,
            summary: `La FDA clasifica este retiro como ${cls} (estado: ${status || "no indicado"}). Producto: ${desc}. Motivo: ${reason}. Empresa: ${firm}.`,
            deepDive: `Registro oficial openFDA ${rec.recall_number ?? ""} (fecha de reporte ${date}). Códigos/lotes afectados: ${codeSnippet || "no especificados"}. Distribución: ${dist}. ${explanationEs} La clasificación Clase I indica riesgo de consecuencias graves; Clase II, riesgo temporal o reversible; Clase III, poco probable que cause daño.`,
          },
          en: {
            title: `FDA recall · ${cls}: ${trunc(desc, 78)}`,
            summary: `FDA classifies this recall as ${cls} (status: ${status || "not stated"}). Product: ${desc}. Reason: ${reason}. Firm: ${firm}.`,
            deepDive: `Official openFDA record ${rec.recall_number ?? ""} (report date ${date}). Affected codes/lots: ${codeSnippet || "not specified"}. Distribution: ${dist}. ${explanationEn} Class I indicates reasonable probability of serious harm; Class II a temporary or reversible risk; Class III a low probability of harm.`,
          },
        },
      },
    });
  }

  matched.sort((a, b) => (a.date < b.date ? 1 : -1));
  return { ok: true, items: matched.slice(0, 3).map((m) => m.item) };
}