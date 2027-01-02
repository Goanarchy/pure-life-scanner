import { openDB, type IDBPDatabase } from "idb";
import type { ResultEnvelope } from "@/lib/contracts/stream";
import type { UserHealthProfile } from "@/lib/contracts/schemas";
import { normalizeProductText, sameGtin } from "@/lib/shared/gtin";

export interface HistoryRecord {
  id: string;
  savedAt: number;
  thumb: string | null;
  result: ResultEnvelope["result"];
  meta: ResultEnvelope["meta"];
}

// v2.0: Profile store
export const PROFILE_STORE = "profile";
export const PROFILE_KEY = "user_profile";

const DB_NAME = "pure-life-scanner";
const STORE = "scans";
const DB_VERSION = 2; // v2: añade store 'profile'
const MAX_RECORDS = 24;

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: "id" });
        }
        // v2.0: profile store (single record, key = "user_profile")
        if (oldVersion < 2 && !db.objectStoreNames.contains(PROFILE_STORE)) {
          db.createObjectStore(PROFILE_STORE, { keyPath: "id" });
        }
      },
    });
  }
  return dbPromise;
}

export async function listHistory(): Promise<HistoryRecord[]> {
  try {
    const db = await getDb();
    const all = (await db.getAll(STORE)) as HistoryRecord[];
    return all.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export async function saveHistory(record: HistoryRecord): Promise<void> {
  try {
    const db = await getDb();
    await db.put(STORE, record);
    const all = (await db.getAll(STORE)) as HistoryRecord[];
    if (all.length > MAX_RECORDS) {
      const oldest = all.sort((a, b) => a.savedAt - b.savedAt).slice(0, all.length - MAX_RECORDS);
      for (const r of oldest) await db.delete(STORE, r.id);
    }
  } catch {
    // IndexedDB puede no estar disponible (modo privado); el análisis sigue funcionando.
  }
}

export async function deleteHistory(id: string): Promise<void> {
  try {
    const db = await getDb();
    await db.delete(STORE, id);
  } catch {
    // ignore
  }
}

export async function clearHistory(): Promise<void> {
  try {
    const db = await getDb();
    await db.clear(STORE);
  } catch {
    // ignore
  }
}

export function newHistoryId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    // fallback
  }
  return `scan-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Busca si el nuevo escaneo corresponde al mismo producto ya guardado en historial:
 * 1. Coincidencia por GTIN canónico (unifica UPC-A de 12 y EAN-13 de 13 dígitos).
 * 2. Si no hay dos GTIN distintos, coincidencia exacta por marca+nombre normalizados.
 */
export function findDuplicateHistory(records: HistoryRecord[], env: ResultEnvelope): HistoryRecord | null {
  const newId = env.result.es.product_identity;
  const newBarcode = newId.barcode;
  const newBrand = normalizeProductText(newId.brand);
  const newName = normalizeProductText(newId.name);
  const newDemo = Boolean(env.meta.demo);

  for (const rec of records) {
    if (Boolean(rec.meta.demo) !== newDemo) continue;
    const oldId = rec.result.es.product_identity;
    if (sameGtin(oldId.barcode, newBarcode)) return rec;
  }

  if (!newName) return null;
  for (const rec of records) {
    if (Boolean(rec.meta.demo) !== newDemo) continue;
    const oldId = rec.result.es.product_identity;
    // Si ambos tienen código de barras válido y NO coinciden, son productos distintos.
    if (oldId.barcode && newBarcode && !sameGtin(oldId.barcode, newBarcode)) continue;
    const oldBrand = normalizeProductText(oldId.brand);
    const oldName = normalizeProductText(oldId.name);
    if (!oldName || oldName !== newName) continue;
    if (newBrand && oldBrand) {
      if (newBrand === oldBrand) return rec;
    } else if (!newBrand && !oldBrand && newName.length >= 6) {
      return rec;
    }
  }
  return null;
}

/**
 * Fusiona un escaneo repetido sobre el registro existente preservando su `id`
 * (mantiene intactos los enlaces del carrito), la mejor miniatura y el resultado más completo.
 */
export function mergeHistoryRecord(
  existing: HistoryRecord,
  env: ResultEnvelope,
  thumb: string | null,
): HistoryRecord {
  const oldScore = existing.result.es.deterministic_verdict.score_0_to_100;
  const newScore = env.result.es.deterministic_verdict.score_0_to_100;
  const keepExistingResult = oldScore !== null && newScore === null;

  const chosenResult: ResultEnvelope["result"] = keepExistingResult
    ? existing.result
    : {
        es: {
          ...env.result.es,
          product_identity: {
            ...env.result.es.product_identity,
            image_url:
              env.result.es.product_identity.image_url ??
              existing.result.es.product_identity.image_url ??
              null,
            brand_logo_url:
              env.result.es.product_identity.brand_logo_url ??
              existing.result.es.product_identity.brand_logo_url ??
              null,
            barcode:
              env.result.es.product_identity.barcode ??
              existing.result.es.product_identity.barcode ??
              null,
          },
        },
        en: {
          ...env.result.en,
          product_identity: {
            ...env.result.en.product_identity,
            image_url:
              env.result.en.product_identity.image_url ??
              existing.result.en.product_identity.image_url ??
              null,
            brand_logo_url:
              env.result.en.product_identity.brand_logo_url ??
              existing.result.en.product_identity.brand_logo_url ??
              null,
            barcode:
              env.result.en.product_identity.barcode ??
              existing.result.en.product_identity.barcode ??
              null,
          },
        },
      };

  return {
    id: existing.id,
    savedAt: Date.now(),
    thumb: thumb ?? existing.thumb,
    result: chosenResult,
    meta: keepExistingResult ? existing.meta : env.meta,
  };
}

/* ---------------------------- Profile (v2.0) ---------------------------- */

export async function getProfile(): Promise<UserHealthProfile | null> {
  try {
    const db = await getDb();
    const record = (await db.get(PROFILE_STORE, PROFILE_KEY)) as UserHealthProfile | undefined;
    return record ?? null;
  } catch {
    return null;
  }
}

export async function saveProfile(profile: UserHealthProfile): Promise<void> {
  try {
    const db = await getDb();
    await db.put(PROFILE_STORE, { ...profile, id: PROFILE_KEY, updatedAt: new Date().toISOString() });
  } catch {
    // IndexedDB puede no estar disponible (modo privado)
  }
}

export async function clearProfile(): Promise<void> {
  try {
    const db = await getDb();
    await db.delete(PROFILE_STORE, PROFILE_KEY);
  } catch {
    // ignore
  }
}

/** Convierte el perfil completo en banderas anónimas para enviar al servidor (sin PII). */
export function profileToRuleFlags(profile: UserHealthProfile | null): import("@/lib/contracts/schemas").ProfileRuleFlags {
  if (!profile) {
    return {
      allergenFlags: [],
      strictSodium: false,
      strictAddedSugar: false,
      strictRefinedCarbs: false,
      strictCaffeine: false,
      strictArtificialSweeteners: false,
      strictSyntheticColors: false,
      goalPostWorkout: false,
      isChild: false,
      isSenior: false,
      isPregnant: false,
    };
  }

  const allergenFlags = [...new Set(profile.allergens.map((a) => a.toLowerCase().trim()))];

  // Mapear condiciones a flags estrictos
  const strictSodium = profile.conditions.includes("hypertension");
  const strictAddedSugar = profile.conditions.includes("diabetes") || profile.conditions.includes("insulin_resistance");
  const strictRefinedCarbs = profile.conditions.includes("diabetes") || profile.conditions.includes("insulin_resistance");
  
  // Edad / embarazo
  const isChild = profile.ageBracket === "child_0_3" || profile.ageBracket === "child_4_12";
  const isTeen = profile.ageBracket === "teen_13_17";
  const isSenior = profile.ageBracket === "senior_65_plus";
  const isPregnant = profile.conditions.includes("pregnancy");

  // Niños y embarazo: cafeína, edulcorantes, colorantes sintéticos
  const strictCaffeine = isChild || isTeen || isPregnant;
  const strictArtificialSweeteners = isChild || isTeen;
  const strictSyntheticColors = isChild || isTeen;

  // Metas
  const goalPostWorkout = profile.goals.includes("performance");

  return {
    allergenFlags,
    strictSodium,
    strictAddedSugar,
    strictRefinedCarbs,
    strictCaffeine,
    strictArtificialSweeteners,
    strictSyntheticColors,
    goalPostWorkout,
    isChild,
    isSenior,
    isPregnant,
  };
}
