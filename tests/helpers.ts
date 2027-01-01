import { emptyNutrientPanel, type NutrientKey, type NutrientPanel } from "@/lib/contracts/schemas";
import type { Bi, Rating } from "@/lib/engine/lexicon";
import type {
  CompletenessParts,
  EvaluatedIngredient,
  RadarSignals,
  ScoreInput,
} from "@/lib/engine/scoring";

export function panel(values: Partial<NutrientPanel> = {}): NutrientPanel {
  return { ...emptyNutrientPanel(), ...values };
}

export function panelFor(key: NutrientKey, value: number | null): NutrientPanel {
  return { ...emptyNutrientPanel(), [key]: value };
}

export const FULL_COMPLETENESS: CompletenessParts = {
  nutrition: 1,
  ingredients: 1,
  identity: 1,
  label: 1,
  radar: 1,
};

export const CLEAN_RADAR: RadarSignals = {
  recallConfirmed: false,
  possibleRecallCount: 0,
  restrictedCount: 0,
  negativeStudyCount: 0,
  positiveCount: 0,
};

export function ingredient(
  key: string,
  rating: Rating,
  opts: { hazardKey?: string | null; names?: Bi } = {},
): EvaluatedIngredient {
  const names: Bi = opts.names ?? { es: key, en: key };
  return {
    key,
    rating,
    hazardKey: opts.hazardKey === undefined ? (rating === "harmful" || rating === "caution" ? key : null) : opts.hazardKey,
    names,
    rawName: key,
  };
}

export function scoreInput(overrides: Partial<ScoreInput> = {}): ScoreInput {
  return {
    per100: panel(),
    basisUnit: "g",
    ingredients: [],
    radar: { ...CLEAN_RADAR },
    completeness: { ...FULL_COMPLETENESS },
    ...overrides,
  };
}
