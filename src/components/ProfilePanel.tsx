"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ShieldCheck, Plus, X } from "lucide-react";
import { Button, Card, Chip } from "./UI";
import { TripsCalendar } from "./TripsCalendar";

type Scope = "personal" | "family" | "both";

interface Member {
  id: string;
  bracket: string;
}

interface ProfileState {
  scope: Scope;
  ageBracket: string;
  goals: string[];
  conditions: string[];
  allergens: string[];
  strict: {
    sodium: boolean;
    sugar: boolean;
    caffeine: boolean;
    colors: boolean;
    sweeteners: boolean;
  };
  members: Member[];
}

const DEFAULT_PROFILE: ProfileState = {
  scope: "personal",
  ageBracket: "adult_18_64",
  goals: ["general_wellness"],
  conditions: [],
  allergens: [],
  strict: { sodium: false, sugar: false, caffeine: false, colors: false, sweeteners: false },
  members: [],
};

const AGE_LABELS: Record<string, string> = {
  child_0_3: "0–3 años",
  child_4_12: "4–12 años",
  teen_13_17: "13–17 años",
  adult_18_64: "Adulto",
  senior_65_plus: "65+",
};

const GOAL_LABELS: Record<string, string> = {
  weight_loss: "Perder peso",
  performance: "Rendimiento",
  glycemic_control: "Glucemia",
  heart_health: "Corazón",
  pregnancy: "Embarazo",
  general_wellness: "Bienestar",
};

const CONDITION_LABELS: Record<string, string> = {
  hypertension: "Hipertensión",
  diabetes: "Diabetes",
  insulin_resistance: "Resistencia a insulina",
  celiac: "Celiaquía",
  pregnancy: "Embarazo",
  kidney_disease: "Enfermedad renal",
};

const ALLERGEN_CHOICES = [" Cacahuete", "Frutos secos", "Leche", "Huevo", "Gluten", "Soja", "Pescado", "Marisco", "Sésamo"];

const STRICT_LABELS: Record<keyof ProfileState["strict"], string> = {
  sodium: "Sodio estricto",
  sugar: "Azúcar estricto",
  caffeine: "Cafeína estricta",
  colors: "Sin colorantes",
  sweeteners: "Sin edulcorantes",
};

const KEY = "pls.profile";

function load(): ProfileState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_PROFILE;
    return { ...DEFAULT_PROFILE, ...(JSON.parse(raw) as ProfileState) };
  } catch {
    return DEFAULT_PROFILE;
  }
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

/**
 * Perfil completo y personalizable: elige alcance (personal / familiar / ambos)
 * y configura cada uno por separado. Se guarda SOLO en el dispositivo.
 */
export function ProfilePanel() {
  const [p, setP] = useState<ProfileState>(DEFAULT_PROFILE);

  useEffect(() => {
    setP(load());
  }, []);

  const save = (next: ProfileState) => {
    setP(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* almacenamiento no disponible */
    }
  };

  const showPersonal = p.scope === "personal" || p.scope === "both";
  const showFamily = p.scope === "family" || p.scope === "both";

  const chip = (on: boolean): React.CSSProperties => ({
    padding: "7px 12px",
    borderRadius: 9999,
    fontSize: 12.5,
    fontWeight: 650,
    cursor: "pointer",
    border: on ? "1px solid #5eff94" : "1px solid rgba(248,255,251,0.14)",
    background: on ? "rgba(94,255,148,0.14)" : "rgba(255,255,255,0.04)",
    color: on ? "#5eff94" : "#c4e4d8",
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Alcance */}
      <Card style={{ padding: 16 }}>
        <div className="pls-eyebrow" style={{ marginBottom: 10 }}>¿Para quién?</div>
        <div style={{ display: "flex", gap: 8 }}>
          {(["personal", "family", "both"] as Scope[]).map((s) => (
            <button key={s} type="button" onClick={() => save({ ...p, scope: s })} style={{ ...chip(p.scope === s), flex: 1 }}>
              {s === "personal" ? "Personal" : s === "family" ? "Familiar" : "Ambos"}
            </button>
          ))}
        </div>
      </Card>

      {showPersonal && (
        <Card style={{ padding: 16 }}>
          <div className="pls-eyebrow" style={{ marginBottom: 10 }}>Perfil personal</div>

          <div style={{ fontSize: 12.5, fontWeight: 650, color: "#9fd8c2", marginBottom: 6 }}>Edad</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
            {Object.entries(AGE_LABELS).map(([k, label]) => (
              <button key={k} type="button" onClick={() => save({ ...p, ageBracket: k })} style={chip(p.ageBracket === k)}>
                {label}
              </button>
            ))}
          </div>

          <div style={{ fontSize: 12.5, fontWeight: 650, color: "#9fd8c2", marginBottom: 6 }}>Metas</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
            {Object.entries(GOAL_LABELS).map(([k, label]) => (
              <button key={k} type="button" onClick={() => save({ ...p, goals: toggle(p.goals, k) })} style={chip(p.goals.includes(k))}>
                {label}
              </button>
            ))}
          </div>

          <div style={{ fontSize: 12.5, fontWeight: 650, color: "#9fd8c2", marginBottom: 6 }}>Condiciones</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
            {Object.entries(CONDITION_LABELS).map(([k, label]) => (
              <button key={k} type="button" onClick={() => save({ ...p, conditions: toggle(p.conditions, k) })} style={chip(p.conditions.includes(k))}>
                {label}
              </button>
            ))}
          </div>

          <div style={{ fontSize: 12.5, fontWeight: 650, color: "#9fd8c2", marginBottom: 6 }}>Alergias</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
            {ALLERGEN_CHOICES.map((a) => (
              <button key={a} type="button" onClick={() => save({ ...p, allergens: toggle(p.allergens, a.trim()) })} style={chip(p.allergens.includes(a.trim()))}>
                {a.trim()}
              </button>
            ))}
          </div>

          <div style={{ fontSize: 12.5, fontWeight: 650, color: "#9fd8c2", marginBottom: 6 }}>Restricciones estrictas</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {(Object.keys(STRICT_LABELS) as (keyof ProfileState["strict"])[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => save({ ...p, strict: { ...p.strict, [k]: !p.strict[k] } })}
                style={chip(p.strict[k])}
              >
                {STRICT_LABELS[k]}
              </button>
            ))}
          </div>
        </Card>
      )}

      {showFamily && (
        <Card style={{ padding: 16 }}>
          <div className="pls-eyebrow" style={{ marginBottom: 10 }}>Familia</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            {p.members.map((m) => (
              <span key={m.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 10px", borderRadius: 9999, background: "rgba(61,214,255,0.12)", border: "1px solid rgba(61,214,255,0.3)", fontSize: 12, color: "#9fd8c2" }}>
                {AGE_LABELS[m.bracket] ?? m.bracket}
                <button
                  type="button"
                  aria-label="Quitar miembro"
                  onClick={() => save({ ...p, members: p.members.filter((x) => x.id !== m.id) })}
                  style={{ background: "none", border: "none", color: "#9fd8c2", cursor: "pointer", display: "flex", padding: 0 }}
                >
                  <X size={13} strokeWidth={2.5} />
                </button>
              </span>
            ))}
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => save({ ...p, members: [...p.members, { id: Math.random().toString(36).slice(2), bracket: "child_4_12" }] })}
            leftIcon={<Plus size={15} strokeWidth={2.5} />}
          >
            Añadir miembro
          </Button>
          {p.members.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
              {p.members.map((m) => (
                <select
                  key={m.id}
                  value={m.bracket}
                  onChange={(e) => save({ ...p, members: p.members.map((x) => (x.id === m.id ? { ...x, bracket: e.target.value } : x)) })}
                  style={{ fontSize: 12, padding: "6px 8px", borderRadius: 10, background: "#0f2a24", color: "#f8fffb", border: "1px solid rgba(248,255,251,0.14)" }}
                >
                  {Object.entries(AGE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>{label}</option>
                  ))}
                </select>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Calendario de visitas al súper (historial) */}
      <TripsCalendar />

      {/* Privacidad */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <Card style={{ padding: 16, background: "rgba(94,255,148,0.07)", border: "1px solid rgba(94,255,148,0.22)" }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
            <span style={{ width: 34, height: 34, borderRadius: 12, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(94,255,148,0.16)", color: "#5eff94" }}>
              <ShieldCheck size={18} strokeWidth={2} />
            </span>
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "#f8fffb", marginBottom: 4 }}>Tu información está a salvo</div>
              <p style={{ fontSize: 12.5, lineHeight: 1.6, color: "#c4e4d8", margin: 0 }}>
                El perfil y tu canasta se guardan solo en este dispositivo. Al escanear, sólo se envían banderas anónimas (ej. "alérgico a cacahuete"), nunca tu nombre ni datos identificativos.
              </p>
            </div>
          </div>
        </Card>
      </motion.div>
    </div>
  );
}

export default ProfilePanel;
