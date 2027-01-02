"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ShieldCheck, Download, Trash2, Check, Sparkles } from "lucide-react";
import { Button, Card } from "./UI";
import {
  clearLumiStorage,
  loadLumiPrefs,
  saveLumiPrefs,
  type LumiMode,
} from "@/lib/lumi/state";
import {
  clearHistory,
  clearProfile,
  getProfile,
  listHistory,
  profileToRuleFlags,
  saveProfile,
} from "@/lib/client/history";
import type { ProfileRuleFlags, UserHealthProfile } from "@/lib/contracts/schemas";
import { usePrefs } from "@/components/providers";

interface ProfilePanelProps {
  onProfileChange?: (flags: ProfileRuleFlags) => void;
  onDataCleared?: () => void;
}

const AGE_OPTIONS: { id: NonNullable<UserHealthProfile["ageBracket"]>; es: string; en: string }[] = [
  { id: "child_0_3", es: "0–3 años", en: "0–3 yrs" },
  { id: "child_4_12", es: "4–12 años", en: "4–12 yrs" },
  { id: "teen_13_17", es: "13–17 años", en: "13–17 yrs" },
  { id: "adult_18_64", es: "Adulto", en: "Adult" },
  { id: "senior_65_plus", es: "65+", en: "65+" },
];

const GOAL_OPTIONS: { id: UserHealthProfile["goals"][number]; es: string; en: string }[] = [
  { id: "general_wellness", es: "Bienestar", en: "Wellness" },
  { id: "weight_loss", es: "Control peso", en: "Weight loss" },
  { id: "performance", es: "Rendimiento", en: "Performance" },
  { id: "glycemic_control", es: "Glucemia", en: "Glycemic control" },
  { id: "heart_health", es: "Corazón", en: "Heart health" },
  { id: "pregnancy", es: "Embarazo", en: "Pregnancy" },
];

const CONDITION_OPTIONS: { id: UserHealthProfile["conditions"][number]; es: string; en: string }[] = [
  { id: "hypertension", es: "Hipertensión", en: "Hypertension" },
  { id: "diabetes", es: "Diabetes", en: "Diabetes" },
  { id: "insulin_resistance", es: "Resistencia insulina", en: "Insulin resistance" },
  { id: "celiac", es: "Celiaquía", en: "Celiac" },
  { id: "pregnancy", es: "Embarazo", en: "Pregnancy" },
  { id: "kidney_disease", es: "Enfermedad renal", en: "Kidney disease" },
];

/** Canonical allergen IDs matching scoringCore.ts ALLERGEN_SYNONYMS */
const ALLERGEN_OPTIONS: { id: string; es: string; en: string }[] = [
  { id: "peanuts", es: "Cacahuete / Maní", en: "Peanuts" },
  { id: "tree_nuts", es: "Frutos secos", en: "Tree nuts" },
  { id: "milk", es: "Leche / Lactosa", en: "Milk / Dairy" },
  { id: "eggs", es: "Huevo", en: "Eggs" },
  { id: "gluten", es: "Gluten / Trigo", en: "Gluten / Wheat" },
  { id: "soy", es: "Soja", en: "Soy" },
  { id: "fish", es: "Pescado", en: "Fish" },
  { id: "shellfish", es: "Mariscos", en: "Shellfish" },
  { id: "sesame", es: "Sésamo", en: "Sesame" },
];

function emptyProfile(): UserHealthProfile {
  return {
    version: 1,
    ageBracket: "adult_18_64",
    goals: ["general_wellness"],
    conditions: [],
    allergens: [],
    dietaryRestrictions: [],
    source: "manual",
    updatedAt: new Date().toISOString(),
  };
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

/**
 * ProfilePanel v2 — Conectado DIRECTAMENTE a IndexedDB (history.ts).
 * Cada cambio se guarda al instante y actualiza las reglas activas del escáner.
 */
export function ProfilePanel({ onProfileChange, onDataCleared }: ProfilePanelProps) {
  const { lang } = usePrefs();
  const es = lang === "es";
  const [profile, setProfile] = useState<UserHealthProfile>(emptyProfile);
  const [savedPulse, setSavedPulse] = useState(false);
  const [lumiMode, setLumiMode] = useState<LumiMode>(() => loadLumiPrefs().mode);

  const changeLumiMode = (mode: LumiMode) => {
    setLumiMode(mode);
    const current = loadLumiPrefs();
    saveLumiPrefs({ ...current, mode, snoozed: false });
    window.dispatchEvent(new Event("pls-lumi-prefs"));
  };

  useEffect(() => {
    void getProfile().then((stored) => {
      if (stored) {
        setProfile({
          version: 1,
          ageBracket: stored.ageBracket ?? "adult_18_64",
          goals: Array.isArray(stored.goals) ? stored.goals : [],
          conditions: Array.isArray(stored.conditions) ? stored.conditions : [],
          allergens: Array.isArray(stored.allergens) ? stored.allergens : [],
          dietaryRestrictions: Array.isArray(stored.dietaryRestrictions) ? stored.dietaryRestrictions : [],
          source: stored.source ?? "manual",
          updatedAt: stored.updatedAt ?? new Date().toISOString(),
        });
      }
    });
  }, []);

  const persist = async (next: UserHealthProfile) => {
    const stamped = { ...next, updatedAt: new Date().toISOString() };
    setProfile(stamped);
    await saveProfile(stamped);
    onProfileChange?.(profileToRuleFlags(stamped));
    setSavedPulse(true);
    window.setTimeout(() => setSavedPulse(false), 1400);
  };

  const exportBackup = async () => {
    const hist = await listHistory();
    const payload = {
      exportedAt: new Date().toISOString(),
      app: "Pure Life Scanner",
      profile,
      historyCount: hist.length,
      history: hist,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pure-life-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const wipeAll = async () => {
    await clearProfile();
    await clearHistory();
    clearLumiStorage();
    setLumiMode("active");
    try {
      localStorage.removeItem("pls.basket");
      localStorage.removeItem("pls.trips");
    } catch {
      // ignore
    }
    const fresh = emptyProfile();
    setProfile(fresh);
    onProfileChange?.(profileToRuleFlags(null));
    onDataCleared?.();
  };

  const chipStyle = (on: boolean): React.CSSProperties => ({
    padding: "8px 13px",
    borderRadius: 9999,
    fontSize: 12.5,
    fontWeight: 650,
    cursor: "pointer",
    border: on ? "1px solid var(--accent)" : "1px solid var(--stroke)",
    background: on ? "var(--accent-soft)" : "var(--glass)",
    color: on ? "var(--accent)" : "var(--ink-muted)",
    transition: "all 150ms ease",
  });

  const activeCount = profile.allergens.length + profile.conditions.length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Live sync indicator */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 2px" }}>
        <div>
          <h2 className="pls-display" style={{ fontSize: 22, fontWeight: 780, color: "var(--ink)", margin: 0 }}>
            {es ? "Perfil de salud" : "Health profile"}
          </h2>
          <p style={{ fontSize: 12.5, color: "var(--ink-faint)", margin: "2px 0 0" }}>
            {activeCount > 0
              ? es
                ? `${activeCount} regla(s) activa(s) en cada escaneo`
                : `${activeCount} active rule(s) applied on every scan`
              : es
                ? "Personaliza alertas y umbrales de puntuación"
                : "Customize alerts and scoring thresholds"}
          </p>
        </div>
        {savedPulse && (
          <motion.span
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: "4px 10px",
              borderRadius: 9999,
              background: "var(--accent-soft)",
              color: "var(--accent)",
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            <Check size={13} strokeWidth={2.5} /> {es ? "Guardado" : "Saved"}
          </motion.span>
        )}
      </div>

      {/* Age bracket */}
      <Card style={{ padding: 16 }}>
        <div className="pls-eyebrow" style={{ marginBottom: 10 }}>{es ? "Rango de edad" : "Age group"}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {AGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => void persist({ ...profile, ageBracket: opt.id })}
              style={chipStyle(profile.ageBracket === opt.id)}
            >
              {es ? opt.es : opt.en}
            </button>
          ))}
        </div>
      </Card>

      {/* Allergens — wired directly to OVERRIDE_ALLERGEN */}
      <Card style={{ padding: 16 }}>
        <div className="pls-eyebrow" style={{ marginBottom: 4 }}>{es ? "Alergias críticas" : "Critical allergens"}</div>
        <p style={{ fontSize: 12, color: "var(--ink-faint)", margin: "0 0 10px" }}>
          {es
            ? "Si se detectan en los ingredientes, la puntuación baja a 0 con alerta roja."
            : "Detected allergens override the score to 0 with a red alert."}
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {ALLERGEN_OPTIONS.map((opt) => {
            const active = profile.allergens.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => void persist({ ...profile, allergens: toggle(profile.allergens, opt.id) })}
                style={{
                  ...chipStyle(active),
                  ...(active ? { borderColor: "var(--crimson)", background: "var(--crimson-soft)", color: "var(--crimson)" } : {}),
                }}
              >
                {es ? opt.es : opt.en}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Conditions */}
      <Card style={{ padding: 16 }}>
        <div className="pls-eyebrow" style={{ marginBottom: 10 }}>{es ? "Condiciones y umbrales estrictos" : "Conditions & strict thresholds"}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {CONDITION_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => void persist({ ...profile, conditions: toggle(profile.conditions, opt.id) })}
              style={chipStyle(profile.conditions.includes(opt.id))}
            >
              {es ? opt.es : opt.en}
            </button>
          ))}
        </div>
      </Card>

      {/* Goals */}
      <Card style={{ padding: 16 }}>
        <div className="pls-eyebrow" style={{ marginBottom: 10 }}>{es ? "Objetivos" : "Goals"}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {GOAL_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => void persist({ ...profile, goals: toggle(profile.goals, opt.id) })}
              style={chipStyle(profile.goals.includes(opt.id))}
            >
              {es ? opt.es : opt.en}
            </button>
          ))}
        </div>
      </Card>

      {/* Lumi Assistant Preferences */}
      <Card style={{ padding: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <Sparkles size={15} style={{ color: "var(--accent)" }} />
          <div className="pls-eyebrow" style={{ margin: 0 }}>{es ? "Asistente Lumi" : "Lumi Companion"}</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {(
            [
              ["active", es ? "Activo" : "Active"],
              ["quiet", es ? "Silencioso" : "Quiet"],
              ["hidden", es ? "Oculto" : "Hidden"],
            ] as [LumiMode, string][]
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => changeLumiMode(m)}
              style={{ ...chipStyle(lumiMode === m), flex: 1 }}
            >
              {label}
            </button>
          ))}
        </div>
      </Card>

      {/* Privacy & Data Management */}
      <Card style={{ padding: 16, background: "var(--accent-soft)", border: "1px solid var(--stroke-strong)" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 12 }}>
          <ShieldCheck size={18} strokeWidth={2.2} style={{ color: "var(--accent)", flexShrink: 0, marginTop: 2 }} />
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>
              {es ? "100% local y privado" : "100% local & private"}
            </div>
            <p style={{ fontSize: 12, lineHeight: 1.55, color: "var(--ink-muted)", margin: "2px 0 0" }}>
              {es
                ? "Tu perfil, historial y carrito viven en IndexedDB en este dispositivo. Al escanear solo se envían banderas anónimas de reglas."
                : "Your profile, history, and cart stay in IndexedDB on this device. Only anonymous rule flags are sent when scanning."}
            </p>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Button variant="secondary" size="sm" fullWidth onClick={() => void exportBackup()} leftIcon={<Download size={14} />}>
            {es ? "Exportar JSON" : "Export JSON"}
          </Button>
          <Button variant="danger" size="sm" fullWidth onClick={() => void wipeAll()} leftIcon={<Trash2 size={14} />}>
            {es ? "Borrar todo" : "Reset data"}
          </Button>
        </div>
      </Card>
    </div>
  );
}

export default ProfilePanel;
