import type { ProfileRuleFlags, ScanResult } from "@/lib/contracts/schemas";
import type { NavKey } from "@/components/BottomNav";
import type { BasketItem } from "@/components/Supermarket";
import { decodeLabel } from "@/lib/engine/labelDecoder";
import { sameGtin, normalizeProductText } from "@/lib/shared/gtin";

export type LumiMood =
  | "idle"
  | "wave"
  | "curious"
  | "scanning"
  | "happy"
  | "celebrate"
  | "cautious"
  | "alert"
  | "profile_guard"
  | "sleep"
  | "blush";

export type LumiMode = "active" | "quiet" | "hidden";

export type LumiBadgeId =
  | "seal_spotter"
  | "hype_detector"
  | "date_detective"
  | "recall_watch"
  | "cart_alchemist"
  | "profile_guardian";

export interface LumiPrefs {
  mode: LumiMode;
  side: "left" | "right";
  yRatio: number; // 0.15 .. 0.85 vertical resting rail position
  snoozed: boolean;
}

export interface LumiProgress {
  xp: number;
  stars: number;
  dailyXpDate: string; // YYYY-MM-DD
  dailyXpEarned: number;
  seenKeysToday: string[];
  streakDays: number;
  lastActiveDate: string | null;
  totalScans: number;
  certsExplored: number;
  claimsExplored: number;
  datesExplored: number;
  radarChecks: number;
  healthySwaps: number;
  unlockedBadges: LumiBadgeId[];
}

export const LUMI_PREFS_KEY = "pls.lumi.prefs";
export const LUMI_PROGRESS_KEY = "pls.lumi.progress";
const DAILY_XP_CAP = 100;

export const DEFAULT_LUMI_PREFS: LumiPrefs = {
  mode: "active",
  side: "right",
  yRatio: 0.78,
  snoozed: false,
};

export const LEVEL_NAMES: { es: string; en: string; minXp: number }[] = [
  { es: "Semilla", en: "Seed", minXp: 0 },
  { es: "Brote", en: "Sprout", minXp: 40 },
  { es: "Yema", en: "Bud", minXp: 100 },
  { es: "Helecho", en: "Fern", minXp: 180 },
  { es: "Flor", en: "Bloom", minXp: 280 },
  { es: "Arboleda", en: "Grove", minXp: 400 },
  { es: "Dosel", en: "Canopy", minXp: 550 },
  { es: "Hoja Mayor", en: "Elder Leaf", minXp: 730 },
  { es: "Hoja Prisma", en: "Prism Leaf", minXp: 950 },
  { es: "Guardián Puro", en: "Pure Guardian", minXp: 1200 },
];

export const BADGE_META: Record<
  LumiBadgeId,
  { title: { es: string; en: string }; desc: { es: string; en: string } }
> = {
  seal_spotter: {
    title: { es: "Cazador de sellos", en: "Seal Spotter" },
    desc: { es: "Revisó 3 certificaciones reales", en: "Explored 3 official certifications" },
  },
  hype_detector: {
    title: { es: "Detector de hype", en: "Hype Detector" },
    desc: { es: "Identificó 3 reclamos o promos", en: "Spotted 3 claims or promos" },
  },
  date_detective: {
    title: { es: "Detective de fechas", en: "Date Detective" },
    desc: { es: "Revisó 3 lotes o fechas", en: "Checked 3 lot codes or dates" },
  },
  recall_watch: {
    title: { es: "Vigía de alertas", en: "Recall Watch" },
    desc: { es: "Consultó el radar de seguridad", en: "Checked safety radar alerts" },
  },
  cart_alchemist: {
    title: { es: "Alquimista del súper", en: "Cart Alchemist" },
    desc: { es: "Cambió un producto bajo por uno ≥70", en: "Swapped a low item for ≥70" },
  },
  profile_guardian: {
    title: { es: "Guardián del perfil", en: "Profile Guardian" },
    desc: { es: "Activó alergias o reglas de salud", en: "Configured allergens or health rules" },
  },
};

export function emptyProgress(today = new Date().toISOString().slice(0, 10)): LumiProgress {
  return {
    xp: 0,
    stars: 0,
    dailyXpDate: today,
    dailyXpEarned: 0,
    seenKeysToday: [],
    streakDays: 0,
    lastActiveDate: null,
    totalScans: 0,
    certsExplored: 0,
    claimsExplored: 0,
    datesExplored: 0,
    radarChecks: 0,
    healthySwaps: 0,
    unlockedBadges: [],
  };
}

export function loadLumiPrefs(): LumiPrefs {
  if (typeof window === "undefined") return { ...DEFAULT_LUMI_PREFS };
  try {
    const raw = window.localStorage.getItem(LUMI_PREFS_KEY);
    if (!raw) return { ...DEFAULT_LUMI_PREFS };
    const parsed = JSON.parse(raw) as Partial<LumiPrefs>;
    return {
      mode: parsed.mode === "quiet" || parsed.mode === "hidden" ? parsed.mode : "active",
      side: parsed.side === "left" ? "left" : "right",
      yRatio:
        typeof parsed.yRatio === "number" && Number.isFinite(parsed.yRatio)
          ? Math.min(0.86, Math.max(0.16, parsed.yRatio))
          : DEFAULT_LUMI_PREFS.yRatio,
      snoozed: Boolean(parsed.snoozed),
    };
  } catch {
    return { ...DEFAULT_LUMI_PREFS };
  }
}

export function saveLumiPrefs(prefs: LumiPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LUMI_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function loadLumiProgress(): LumiProgress {
  if (typeof window === "undefined") return emptyProgress();
  try {
    const raw = window.localStorage.getItem(LUMI_PROGRESS_KEY);
    if (!raw) return emptyProgress();
    const parsed = JSON.parse(raw) as Partial<LumiProgress>;
    return { ...emptyProgress(), ...parsed };
  } catch {
    return emptyProgress();
  }
}

export function saveLumiProgress(progress: LumiProgress): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LUMI_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // ignore storage errors
  }
}

export function clearLumiStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LUMI_PREFS_KEY);
    window.localStorage.removeItem(LUMI_PROGRESS_KEY);
  } catch {
    // ignore
  }
}

export function getLevelInfo(xp: number): {
  level: number;
  name: { es: string; en: string };
  currentMin: number;
  nextMin: number | null;
  pct: number;
} {
  let idx = 0;
  for (let i = 0; i < LEVEL_NAMES.length; i++) {
    if (xp >= LEVEL_NAMES[i].minXp) idx = i;
  }
  const current = LEVEL_NAMES[idx];
  const next = LEVEL_NAMES[idx + 1] ?? null;
  const pct = next ? Math.min(100, Math.round(((xp - current.minXp) / (next.minXp - current.minXp)) * 100)) : 100;
  return {
    level: idx + 1,
    name: { es: current.es, en: current.en },
    currentMin: current.minXp,
    nextMin: next?.minXp ?? null,
    pct,
  };
}

function dayDiff(a: string, b: string): number {
  const ta = Date.parse(`${a}T00:00:00Z`);
  const tb = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return 999;
  return Math.round((tb - ta) / 86_400_000);
}

function grantBadge(p: LumiProgress, id: LumiBadgeId): boolean {
  if (p.unlockedBadges.includes(id)) return false;
  p.unlockedBadges = [...p.unlockedBadges, id];
  return true;
}

function addXp(p: LumiProgress, amount: number, today: string): void {
  if (p.dailyXpDate !== today) {
    p.dailyXpDate = today;
    p.dailyXpEarned = 0;
    p.seenKeysToday = [];
  }
  const allowed = Math.max(0, Math.min(amount, DAILY_XP_CAP - p.dailyXpEarned));
  p.xp += allowed;
  p.dailyXpEarned += allowed;
}

export function applyLumiEvent(
  prev: LumiProgress,
  event:
    | { kind: "scan"; productKey: string; isDemo: boolean; score?: number | null }
    | { kind: "label_explore"; category: string }
    | { kind: "radar_check" }
    | { kind: "healthy_swap"; starsBonus?: number }
    | { kind: "profile_configured" },
  today = new Date().toISOString().slice(0, 10),
): { progress: LumiProgress; newBadges: LumiBadgeId[]; starsAwarded: number } {
  const p: LumiProgress = {
    ...prev,
    seenKeysToday: [...prev.seenKeysToday],
    unlockedBadges: [...prev.unlockedBadges],
  };
  const newBadges: LumiBadgeId[] = [];
  let starsAwarded = 0;

  if (p.dailyXpDate !== today) {
    p.dailyXpDate = today;
    p.dailyXpEarned = 0;
    p.seenKeysToday = [];
  }

  switch (event.kind) {
    case "scan": {
      if (event.isDemo) break;
      const normKey = event.productKey.trim().toLowerCase();
      if (!p.seenKeysToday.includes(normKey)) {
        p.seenKeysToday.push(normKey);
        p.totalScans += 1;
        addXp(p, 10, today);
        if (typeof event.score === "number") {
          if (event.score >= 85) starsAwarded = 2;
          else if (event.score >= 70) starsAwarded = 1;
          p.stars += starsAwarded;
        }
      }
      if (!p.lastActiveDate) {
        p.streakDays = 1;
        p.lastActiveDate = today;
      } else {
        const diff = dayDiff(p.lastActiveDate, today);
        if (diff === 1 || diff === 2) {
          // 1-day rest grace period (never shames gaps!)
          p.streakDays += 1;
          p.lastActiveDate = today;
        } else if (diff > 2) {
          p.streakDays = 1;
          p.lastActiveDate = today;
        }
      }
      break;
    }
    case "label_explore": {
      addXp(p, 5, today);
      if (event.category === "certification") {
        p.certsExplored += 1;
        if (p.certsExplored >= 3 && grantBadge(p, "seal_spotter")) newBadges.push("seal_spotter");
      } else if (event.category === "promotion" || event.category === "seasonal" || event.category === "claim") {
        p.claimsExplored += 1;
        if (p.claimsExplored >= 3 && grantBadge(p, "hype_detector")) newBadges.push("hype_detector");
      } else if (event.category === "date" || event.category === "code") {
        p.datesExplored += 1;
        if (p.datesExplored >= 3 && grantBadge(p, "date_detective")) newBadges.push("date_detective");
      }
      break;
    }
    case "radar_check": {
      p.radarChecks += 1;
      addXp(p, 6, today);
      if (grantBadge(p, "recall_watch")) newBadges.push("recall_watch");
      break;
    }
    case "healthy_swap": {
      p.healthySwaps += 1;
      addXp(p, 15, today);
      starsAwarded = event.starsBonus ?? 3;
      p.stars += starsAwarded;
      if (grantBadge(p, "cart_alchemist")) newBadges.push("cart_alchemist");
      break;
    }
    case "profile_configured": {
      if (grantBadge(p, "profile_guardian")) newBadges.push("profile_guardian");
      break;
    }
  }

  return { progress: p, newBadges, starsAwarded };
}

export interface SwapImprovement {
  oldTitle: string;
  newTitle: string;
  scoreDelta: number;
  sugarDelta: number | null;
  sodiumDelta: number | null;
  satFatDelta: number | null;
  harmfulDelta: number;
  starsEarned: number;
}

/** Calcula los datos reales de mejora al cambiar un producto del carrito por otro mejor. */
export function computeSwapImprovement(oldItem: BasketItem, newItem: BasketItem): SwapImprovement | null {
  if (oldItem.score === null || newItem.score === null) return null;
  const scoreDelta = newItem.score - oldItem.score;
  if (scoreDelta <= 0) return null;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  return {
    oldTitle: oldItem.title,
    newTitle: newItem.title,
    scoreDelta,
    sugarDelta:
      oldItem.sugars !== null && newItem.sugars !== null ? round1(newItem.sugars - oldItem.sugars) : null,
    sodiumDelta:
      oldItem.sodium !== null && newItem.sodium !== null ? Math.round(newItem.sodium - oldItem.sodium) : null,
    satFatDelta:
      oldItem.satfat !== null && newItem.satfat !== null ? round1(newItem.satfat - oldItem.satfat) : null,
    harmfulDelta: newItem.harmful - oldItem.harmful,
    starsEarned: scoreDelta >= 25 ? 4 : scoreDelta >= 12 ? 3 : 2,
  };
}

export function productProgressKey(result: ScanResult): string {
  const b = result.product_identity.barcode;
  if (b) {
    // Normalize UPC-A (12) vs EAN-13 (13) so re-scans never double-count XP
    const digits = b.replace(/\D/g, "");
    if (digits.length >= 8 && digits.length <= 14) return `gtin:${digits.padStart(14, "0")}`;
  }
  return `name:${normalizeProductText(result.product_identity.brand)}|${normalizeProductText(result.product_identity.name)}`;
}

export interface LumiMoodContext {
  nav: NavKey;
  result: ScanResult | null;
  needPhoto: boolean;
  scanning: boolean;
  barcodeLoading: boolean;
  online: boolean;
  basket: BasketItem[];
  profileFlags: ProfileRuleFlags | null;
  idleSleep: boolean;
  lang: "es" | "en";
}

/** Determina de forma determinista el estado emocional y burbuja opcional de Lumi. */
export function resolveLumiMood(ctx: LumiMoodContext): {
  mood: LumiMood;
  autoBubble: string | null;
  bubbleKey: string | null;
} {
  const es = ctx.lang === "es";

  if (ctx.scanning || ctx.barcodeLoading) {
    return { mood: "scanning", autoBubble: null, bubbleKey: null };
  }

  if (ctx.result) {
    const v = ctx.result.deterministic_verdict;
    const score = v.score_0_to_100;
    const hasRecall = ctx.result.global_intelligence.active_recalls.length > 0;
    const hasAllergenOverride = v.score_breakdown.some((b) => b.dimension === "override" && b.rule_id.includes("ALLERGEN"));
    const decoded = decodeLabel(ctx.result, ctx.lang);
    const keyBase = `${ctx.result.product_identity.barcode ?? ctx.result.product_identity.name ?? "p"}`;

    if (hasAllergenOverride) {
      return {
        mood: "profile_guard",
        autoBubble: es
          ? "Alerta de perfil: coincide con un alérgeno guardado."
          : "Profile alert: matches a saved allergen.",
        bubbleKey: `allergen:${keyBase}`,
      };
    }
    if (hasRecall) {
      return {
        mood: "profile_guard",
        autoBubble: es
          ? "Detecté un retiro oficial activo para este producto."
          : "An active official recall was detected for this product.",
        bubbleKey: `recall:${keyBase}`,
      };
    }
    if (ctx.idleSleep) return { mood: "sleep", autoBubble: null, bubbleKey: null };
    if (score !== null && score >= 80) {
      return {
        mood: "celebrate",
        autoBubble: es
          ? `Gran perfil (${score}/100). ¿Revisamos la etiqueta?`
          : `Strong profile (${score}/100). Want to check the label?`,
        bubbleKey: `high:${keyBase}`,
      };
    }
    if (score !== null && score < 50) {
      return {
        mood: "alert",
        autoBubble: es
          ? `Puntaje bajo (${score}/100). Tócame para ver por qué.`
          : `Low score (${score}/100). Tap me to see why.`,
        bubbleKey: `low:${keyBase}`,
      };
    }
    if (ctx.needPhoto) {
      return {
        mood: "curious",
        autoBubble: es
          ? "Falta un ángulo para completar el análisis."
          : "One more angle completes this analysis.",
        bubbleKey: `need:${keyBase}`,
      };
    }
    if (decoded.some((d) => d.category === "promotion" || d.category === "seasonal")) {
      return {
        mood: "curious",
        autoBubble: es
          ? "Vi notas de promo o época en el envase."
          : "I spotted promo or seasonal notes on the pack.",
        bubbleKey: `promo:${keyBase}`,
      };
    }
    if (score !== null && score < 70) {
      return { mood: "cautious", autoBubble: null, bubbleKey: null };
    }
    return { mood: "happy", autoBubble: null, bubbleKey: null };
  }

  if (!ctx.online) {
    return {
      mood: "cautious",
      autoBubble: es ? "Sin red — tu historial sigue disponible." : "Offline — your history stays available.",
      bubbleKey: "offline",
    };
  }

  if (ctx.idleSleep) return { mood: "sleep", autoBubble: null, bubbleKey: null };

  if (ctx.nav === "cart") {
    if (ctx.basket.length === 0) return { mood: "curious", autoBubble: null, bubbleKey: null };
    const scores = ctx.basket.map((i) => i.score).filter((s): s is number => s !== null);
    const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
    if (avg !== null && avg >= 70) return { mood: "happy", autoBubble: null, bubbleKey: null };
    if (avg !== null && avg < 45) return { mood: "cautious", autoBubble: null, bubbleKey: null };
    return { mood: "idle", autoBubble: null, bubbleKey: null };
  }

  if (ctx.nav === "home") {
    return { mood: "wave", autoBubble: null, bubbleKey: null };
  }

  return { mood: "idle", autoBubble: null, bubbleKey: null };
}

export function isSameCartProduct(a: string | null | undefined, b: string | null | undefined): boolean {
  return sameGtin(a, b);
}
