/**
 * HealthSyncAdapter — Capa de sincronización de salud agnóstica.
 * Hoy: implementación PWA funcional (manual + import JSON local).
 * Futuro: Health Connect (Android) / Apple Health (iOS vía Capacitor).
 * Todo procesamiento 100% en cliente; nunca sube datos de salud al servidor.
 */

import type { UserHealthProfile } from "@/lib/contracts/schemas";

export interface HealthSyncAdapter {
  /** Fuente de donde proviene el perfil. */
  readonly source: "manual" | "health_import" | "health_connect";
  /** Indica si la plataforma nativa está disponible. */
  readonly isNativeAvailable: boolean;
  /** Obtiene el perfil actual (puede lanzar si no hay permisos). */
  getProfile(): Promise<UserHealthProfile | null>;
  /** Guarda/actualiza el perfil. */
  saveProfile(profile: UserHealthProfile): Promise<void>;
  /** Solicita permisos nativos (no-op en implementación manual). */
  requestPermissions(): Promise<boolean>;
  /** Importa desde archivo exportado (JSON/XML de Apple Health / Google Fit / Health Connect). */
  importFromFile(file: File): Promise<UserHealthProfile>;
}

/** Perfil por defecto vacío. */
function emptyProfile(): UserHealthProfile {
  return {
    version: 1,
    ageBracket: null,
    goals: [],
    conditions: [],
    allergens: [],
    dietaryRestrictions: [],
    source: "manual",
    updatedAt: new Date().toISOString(),
  };
}

/** Parser genérico de exportaciones de salud conocidas. */
function parseHealthExport(json: unknown): Partial<UserHealthProfile> | null {
  if (!json || typeof json !== "object") return null;
  const obj = json as Record<string, unknown>;

  // Formato Apple Health (export.xml -> JSON convertido) / Health Connect / Google Fit
  // Buscamos campos comunes: dateOfBirth, biologicalSex, allergies, conditions, etc.
  const profile: Partial<UserHealthProfile> = { version: 1, source: "health_import" };

  // Edad / rango etario
  if (typeof obj.dateOfBirth === "string" || typeof obj.birthDate === "string") {
    const dob = new Date((obj.dateOfBirth ?? obj.birthDate) as string);
    if (!isNaN(dob.getTime())) {
      const age = Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
      if (age <= 3) profile.ageBracket = "child_0_3";
      else if (age <= 12) profile.ageBracket = "child_4_12";
      else if (age <= 17) profile.ageBracket = "teen_13_17";
      else if (age <= 64) profile.ageBracket = "adult_18_64";
      else profile.ageBracket = "senior_65_plus";
    }
  } else if (typeof obj.ageBracket === "string") {
    profile.ageBracket = obj.ageBracket as UserHealthProfile["ageBracket"];
  }

  // Alergias
  if (Array.isArray(obj.allergies)) {
    profile.allergens = obj.allergies.filter((a): a is string => typeof a === "string");
  } else if (Array.isArray(obj.allergens)) {
    profile.allergens = obj.allergens.filter((a): a is string => typeof a === "string");
  }

  // Condiciones médicas
  if (Array.isArray(obj.conditions)) {
    profile.conditions = obj.conditions
      .filter((c): c is string => typeof c === "string")
      .map((c) => c.toLowerCase().replace(/\s+/g, "_"))
      .filter((c): c is UserHealthProfile["conditions"][number] => ["hypertension", "diabetes", "insulin_resistance", "celiac", "pregnancy", "kidney_disease"].includes(c));
  } else if (Array.isArray(obj.medicalConditions)) {
    profile.conditions = obj.medicalConditions
      .filter((c): c is string => typeof c === "string")
      .map((c) => c.toLowerCase().replace(/\s+/g, "_"))
      .filter((c): c is UserHealthProfile["conditions"][number] => ["hypertension", "diabetes", "insulin_resistance", "celiac", "pregnancy", "kidney_disease"].includes(c));
  }

  // Restricciones dietéticas
  if (Array.isArray(obj.dietaryRestrictions)) {
    profile.dietaryRestrictions = obj.dietaryRestrictions.filter((d): d is string => typeof d === "string");
  }

  // Metas
  if (Array.isArray(obj.goals)) {
    profile.goals = obj.goals
      .filter((g): g is string => typeof g === "string")
      .map((g) => g.toLowerCase().replace(/\s+/g, "_"))
      .filter((g): g is UserHealthProfile["goals"][number] => ["weight_loss", "performance", "glycemic_control", "heart_health", "pregnancy", "general_wellness"].includes(g));
  }

  return profile;
}

/** Implementación manual/PWA (funciona hoy sin dependencias nativas). */
export class ManualHealthSync implements HealthSyncAdapter {
  readonly source = "manual" as const;
  readonly isNativeAvailable = false;

  async getProfile(): Promise<UserHealthProfile | null> {
    // En implementación manual, el perfil vive en IndexedDB (history.ts)
    const { getProfile } = await import("./history");
    return getProfile();
  }

  async saveProfile(profile: UserHealthProfile): Promise<void> {
    const { saveProfile } = await import("./history");
    await saveProfile({ ...profile, source: "manual", updatedAt: new Date().toISOString() });
  }

  async requestPermissions(): Promise<boolean> {
    // No-op en manual
    return true;
  }

  async importFromFile(file: File): Promise<UserHealthProfile> {
    const text = await file.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      // Intentar XML simple (Apple Health export.xml) - parsing muy básico
      if (file.name.endsWith(".xml") || text.trim().startsWith("<")) {
        throw new Error("Formato XML no soportado directamente. Convierte a JSON primero.");
      }
      throw new Error("Archivo no es JSON válido.");
    }

    const parsed = parseHealthExport(json);
    if (!parsed) throw new Error("No se pudieron extraer datos de salud del archivo.");

    const merged: UserHealthProfile = {
      ...emptyProfile(),
      ...parsed,
      source: "health_import",
      updatedAt: new Date().toISOString(),
    };
    await this.saveProfile(merged);
    return merged;
  }
}

/** Factory para obtener el adapter según disponibilidad (hoy siempre Manual). */
export async function getHealthSyncAdapter(): Promise<HealthSyncAdapter> {
  // Futuro: detectar Capacitor / Health Connect / Apple Health
  // if (isNativePlatform()) return new NativeHealthSync();
  return new ManualHealthSync();
}