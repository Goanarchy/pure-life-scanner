/**
 * Planificador semanal de comidas (localStorage) + detección de recordatorio
 * temprano ("Hoy hay Almuerzo/Cena sabroso de: XXXXX").
 */

import type { RecipeProfile } from "./engine";

export type MealType = "lunch" | "dinner";

export interface PlannedMeal {
  id: string;
  date: string; // YYYY-MM-DD
  mealType: MealType;
  recipe: RecipeProfile;
  createdAt: number;
}

export const MEAL_PLAN_KEY = "pls.mealplan";
const DISMISSED_KEY = "pls.mealplan.dismissed";
const NOTIFIED_KEY = "pls.mealplan.notified";

export const WEEKDAYS = [
  { day: 1, es: "Lun", en: "Mon" },
  { day: 2, es: "Mar", en: "Tue" },
  { day: 3, es: "Mié", en: "Wed" },
  { day: 4, es: "Jue", en: "Thu" },
  { day: 5, es: "Vie", en: "Fri" },
  { day: 6, es: "Sáb", en: "Sat" },
  { day: 0, es: "Dom", en: "Sun" },
] as const;

export function todayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Devuelve la próxima fecha YYYY-MM-DD que cae en el día de la semana indicado (0=Dom..6=Sáb). */
export function nextDateForWeekday(targetWeekday: number, now = new Date()): string {
  const current = now.getDay();
  let diff = (targetWeekday - current + 7) % 7;
  // Si elige hoy, se agenda para hoy mismo
  if (diff < 0) diff += 7;
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  return todayIso(target);
}

export function formatMealDate(dateStr: string, lang: "es" | "en"): string {
  try {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(y, (m ?? 1) - 1, d ?? 1);
    return dt.toLocaleDateString(lang === "es" ? "es-ES" : "en-US", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  } catch {
    return dateStr;
  }
}

export function loadMealPlan(): PlannedMeal[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MEAL_PLAN_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as PlannedMeal[];
    return Array.isArray(list) ? list.sort((a, b) => a.date.localeCompare(b.date)) : [];
  } catch {
    return [];
  }
}

export function saveMealPlan(list: PlannedMeal[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MEAL_PLAN_KEY, JSON.stringify(list.slice(0, 28)));
    window.dispatchEvent(new Event("pls-mealplan"));
  } catch {
    // ignore storage errors
  }
}

export function scheduleMeal(date: string, mealType: MealType, recipe: RecipeProfile): PlannedMeal[] {
  const current = loadMealPlan();
  const id = `${date}:${mealType}`;
  const filtered = current.filter((m) => m.id !== id);
  const next = [...filtered, { id, date, mealType, recipe, createdAt: Date.now() }].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  saveMealPlan(next);
  return next;
}

export function removePlannedMeal(id: string): PlannedMeal[] {
  const next = loadMealPlan().filter((m) => m.id !== id);
  saveMealPlan(next);
  return next;
}

export function getTodaysMeals(list: PlannedMeal[], now = new Date()): PlannedMeal[] {
  const today = todayIso(now);
  return list.filter((m) => m.date === today);
}

export function isTodayBannerDismissed(now = new Date()): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === todayIso(now);
  } catch {
    return false;
  }
}

export function dismissTodayBanner(now = new Date()): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DISMISSED_KEY, todayIso(now));
  } catch {
    // ignore
  }
}

/** Dispara notificación nativa del navegador una vez al día si el usuario dio permiso. */
export async function maybeNotifyTodayMeal(meal: PlannedMeal, lang: "es" | "en"): Promise<void> {
  if (typeof window === "undefined" || typeof Notification === "undefined") return;
  try {
    if (Notification.permission !== "granted") return;
    const key = `${todayIso()}:${meal.id}`;
    if (window.localStorage.getItem(NOTIFIED_KEY) === key) return;
    const mealWord = meal.mealType === "lunch"
      ? (lang === "es" ? "Almuerzo" : "Lunch")
      : (lang === "es" ? "Cena" : "Dinner");
    new Notification(
      lang === "es"
        ? `Hoy hay ${mealWord} sabroso de: ${meal.recipe.title}`
        : `Tasty ${mealWord} today: ${meal.recipe.title}`,
      {
        body: lang === "es"
          ? `${meal.recipe.flag} ${meal.recipe.country} · Abre Pure Life para ver la receta y video.`
          : `${meal.recipe.flag} ${meal.recipe.country} · Open Pure Life for the full recipe & video.`,
        icon: "/icons/icon-192.png?v=2",
      },
    );
    window.localStorage.setItem(NOTIFIED_KEY, key);
  } catch {
    // ignore notification errors on unsupported contexts
  }
}

export async function requestMealNotifications(): Promise<boolean> {
  if (typeof window === "undefined" || typeof Notification === "undefined") return false;
  try {
    if (Notification.permission === "granted") return true;
    const perm = await Notification.requestPermission();
    return perm === "granted";
  } catch {
    return false;
  }
}
