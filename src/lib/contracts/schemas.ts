import { z } from "zod";

/* ------------------------------------------------------------------ */
/*  Primitivos compartidos                                             */
/* ------------------------------------------------------------------ */

export const ConfidenceSchema = z.enum(["high", "medium", "low"]);
export type Confidence = z.infer<typeof ConfidenceSchema>;

export const RequestedAngleSchema = z.enum([
  "front_of_pack",
  "nutrition_facts",
  "ingredients_list",
  "barcode",
  "back_of_pack",
  "side_panel",
  "other",
]);
export type RequestedAngle = z.infer<typeof RequestedAngleSchema>;

export const NUTRIENT_KEYS = [
  "energy_kcal",
  "energy_kj",
  "total_fat_g",
  "saturated_fat_g",
  "trans_fat_g",
  "cholesterol_mg",
  "sodium_mg",
  "salt_g",
  "total_carbohydrate_g",
  "dietary_fiber_g",
  "total_sugars_g",
  "added_sugars_g",
  "protein_g",
  "vitamin_d_mcg",
  "calcium_mg",
  "iron_mg",
  "potassium_mg",
] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];
export type NutrientPanel = Record<NutrientKey, number | null>;

const nullableNumber = z.number().finite().nullable();
const nullableString = z.string().nullable();

/* ------------------------------------------------------------------ */
/*  v2.0 — Perfil de salud, contexto de voz, banderas de perfil        */
/* ------------------------------------------------------------------ */

export const UserHealthProfileSchema = z
  .object({
    version: z.literal(1),
    ageBracket: z.enum(["child_0_3", "child_4_12", "teen_13_17", "adult_18_64", "senior_65_plus"]).nullable(),
    goals: z.array(z.enum(["weight_loss", "performance", "glycemic_control", "heart_health", "pregnancy", "general_wellness"])).default([]),
    conditions: z.array(z.enum(["hypertension", "diabetes", "insulin_resistance", "celiac", "pregnancy", "kidney_disease"])).default([]),
    allergens: z.array(z.string()).default([]),
    dietaryRestrictions: z.array(z.string()).default([]),
    source: z.enum(["manual", "health_import", "health_connect"]).default("manual"),
    updatedAt: z.string().datetime(),
  })
  .strict();
export type UserHealthProfile = z.infer<typeof UserHealthProfileSchema>;

export const ScanContextOverrideSchema = z
  .object({
    targetUser: z.enum(["self", "child_0_3", "child_4_12", "teen_13_17", "senior_65_plus", "pregnant_person"]).nullable(),
    extraAllergens: z.array(z.string()).default([]),
    goalOverride: z.enum(["post_workout", "breakfast", "snack", "meal_replacement", "hydration"]).nullable(),
    rawTranscript: z.string(),
    extractedAt: z.string().datetime(),
  })
  .strict();
export type ScanContextOverride = z.infer<typeof ScanContextOverrideSchema>;

export const ProfileRuleFlagsSchema = z
  .object({
    allergenFlags: z.array(z.string()).default([]),
    strictSodium: z.boolean().default(false),
    strictAddedSugar: z.boolean().default(false),
    strictRefinedCarbs: z.boolean().default(false),
    strictCaffeine: z.boolean().default(false),
    strictArtificialSweeteners: z.boolean().default(false),
    strictSyntheticColors: z.boolean().default(false),
    goalPostWorkout: z.boolean().default(false),
    isChild: z.boolean().default(false),
    isSenior: z.boolean().default(false),
    isPregnant: z.boolean().default(false),
  })
  .strict();
export type ProfileRuleFlags = z.infer<typeof ProfileRuleFlagsSchema>;

export const NutrientPanelSchema = z
  .object(
    Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, nullableNumber])) as Record<
      NutrientKey,
      typeof nullableNumber
    >,
  )
  .strict();

export function emptyNutrientPanel(): NutrientPanel {
  return Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, null])) as NutrientPanel;
}

/* ------------------------------------------------------------------ */
/*  Salida estricta del extractor visual (lo que ve el LLM)            */
/* ------------------------------------------------------------------ */

export const ScanQualitySchema = z
  .object({
    confidence: ConfidenceSchema,
    needs_additional_photo: z.boolean(),
    additional_photo_reason: nullableString,
    requested_angle: RequestedAngleSchema.nullable(),
  })
  .strict();
export type ScanQuality = z.infer<typeof ScanQualitySchema>;

const ExtractorIdentitySchema = z
  .object({
    brand: nullableString,
    name: nullableString,
    variant: nullableString,
    category: nullableString,
    barcode: nullableString,
    net_content: nullableString,
    verified_via: z.literal("label"),
  })
  .strict();

const RadiographySchema = z
  .object({
    dates_and_lots: z.array(
      z
        .object({
          kind: z.enum([
            "best_by",
            "use_by",
            "expiration",
            "manufacture",
            "packaging",
            "lot_code",
            "plant_code",
            "time_code",
            "other",
          ]),
          raw_text: z.string(),
          parsed_value: nullableString,
          confidence: ConfidenceSchema,
        })
        .strict(),
    ),
    regulatory_and_deposit_codes: z.array(
      z
        .object({
          code_type: z.enum([
            "deposit",
            "inspection_mark",
            "establishment_code",
            "internal_code",
            "qr_or_smartlabel",
            "recycling_code",
            "other",
          ]),
          raw_text: z.string(),
          jurisdiction: nullableString,
          confidence: ConfidenceSchema,
        })
        .strict(),
    ),
    symbols_and_certifications: z.array(
      z
        .object({
          name_raw: z.string(),
          raw_text: nullableString,
          confidence: ConfidenceSchema,
          basis: z.enum(["readable_text", "recognized_symbol", "ambiguous"]),
        })
        .strict(),
    ),
    editorial_and_promos: z
      .array(
        z
          .object({
            kind: z.enum([
              "promotion",
              "seasonal_or_edition",
              "marketing_claim",
              "origin_or_story",
              "other",
            ]),
            raw_text: z.string(),
            confidence: ConfidenceSchema,
          })
          .strict(),
      )
      .default([]),
    warnings_and_storage: z.array(
      z
        .object({
          kind: z.enum([
            "allergen_contains",
            "allergen_may_contain",
            "storage",
            "safety_warning",
            "caffeine",
            "sweetener_warning",
            "usage",
            "other",
          ]),
          raw_text: z.string(),
          confidence: ConfidenceSchema,
        })
        .strict(),
    ),
    manufacturer_info: z
      .object({
        raw_text: nullableString,
        name: nullableString,
        address: nullableString,
        country: nullableString,
        phone: nullableString,
        website: nullableString,
        confidence: ConfidenceSchema,
      })
      .strict(),
    traceability: z
      .object({
        lot_code: nullableString,
        plant_code: nullableString,
        pack_date: nullableString,
        best_by_date: nullableString,
        gtin_gs1: nullableString,
      })
      .strict(),
  })
  .strict();

export const NutritionLabelExtractionSchema = z
  .object({
    serving_size_raw: nullableString,
    servings_per_container_raw: nullableString,
    basis_unit: z.enum(["g", "ml", "unknown"]),
    panel_basis: z.enum(["per_serving", "per_100", "unknown"]),
    panel_values: NutrientPanelSchema,
    other_nutrients: z.array(
      z
        .object({
          name_raw: z.string(),
          amount_raw: z.string(),
          percent_dv_raw: nullableString,
        })
        .strict(),
    ),
    panel_complete: z.boolean(),
    confidence: ConfidenceSchema,
  })
  .strict();
export type NutritionLabelExtraction = z.infer<typeof NutritionLabelExtractionSchema>;

export const VisualExtractionSchema = z
  .object({
    scan_quality: ScanQualitySchema,
    product_identity: ExtractorIdentitySchema,
    label_radiography: RadiographySchema,
    nutrition_label: NutritionLabelExtractionSchema,
    ingredients_raw: z.array(z.string()),
    ingredients_list_complete: z.boolean(),
  })
  .strict();
export type VisualExtraction = z.infer<typeof VisualExtractionSchema>;

/* ------------------------------------------------------------------ */
/*  Contrato raiz ensamblado por el servidor                           */
/* ------------------------------------------------------------------ */

export const VerifiedViaSchema = z.enum([
  "label",
  "barcode_off",
  "barcode_usda",
  "barcode_off+label",
  "barcode_usda+label",
  "barcode_off+usda+label",
  "none",
]);
export type VerifiedVia = z.infer<typeof VerifiedViaSchema>;

export const EvidenceSchema = z
  .object({
    name: z.string(),
    url: z.string().url(),
  })
  .strict();
export type Evidence = z.infer<typeof EvidenceSchema>;

export const IngredientAuditSchema = z
  .object({
    raw_name: z.string(),
    normalized_name: z.string(),
    rating: z.enum(["beneficial", "neutral", "caution", "harmful"]),
    nutritional_value_note: z.string(),
    health_impact_note: z.string(),
    regulatory_flags: z.array(z.string()),
    deep_dive_detail: z.string(),
    lexicon_id: nullableString,
    evidence: z.array(EvidenceSchema),
  })
  .strict();
export type IngredientAudit = z.infer<typeof IngredientAuditSchema>;

export const IntelItemSchema = z
  .object({
    title: z.string(),
    summary: z.string(),
    sentiment: z.enum(["positive", "neutral", "negative", "mixed"]),
    date: z.string().regex(/^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$/),
    source_name: z.string(),
    source_url: z.string().url(),
    deep_dive_detail: z.string(),
  })
  .strict();
export type IntelItem = z.infer<typeof IntelItemSchema>;

export const GlobalIntelligenceSchema = z
  .object({
    active_recalls: z.array(IntelItemSchema),
    banned_or_restricted_countries: z.array(IntelItemSchema),
    lab_tests_and_studies: z.array(IntelItemSchema),
    recent_news: z.array(IntelItemSchema),
    last_checked_at: z.string(),
  })
  .strict();
export type GlobalIntelligence = z.infer<typeof GlobalIntelligenceSchema>;

export const RedFlagSchema = z
  .object({
    rule_id: z.string(),
    label: z.string(),
    severity: z.enum(["amber", "red"]),
    detail: z.string(),
  })
  .strict();
export type RedFlag = z.infer<typeof RedFlagSchema>;

export const NutritionAnalysisSchema = z
  .object({
    serving_size: nullableString,
    servings_per_container: nullableNumber,
    basis_unit: z.enum(["g", "ml", "unknown"]),
    per_serving: NutrientPanelSchema,
    per_container: NutrientPanelSchema,
    per_100_units: NutrientPanelSchema,
    red_flags: z.array(RedFlagSchema),
  })
  .strict();
export type NutritionAnalysis = z.infer<typeof NutritionAnalysisSchema>;

export const ProductIdentitySchema = z
  .object({
    brand: nullableString,
    name: nullableString,
    variant: nullableString,
    category: nullableString,
    barcode: nullableString,
    net_content: nullableString,
    image_url: nullableString.optional(),
    brand_logo_url: nullableString.optional(),
    image_source: z.enum(["off", "upcitemdb", "none"]).optional(),
    brand_logo_source: z.enum(["wikimedia", "domain_icon", "none"]).optional(),
    verified_via: VerifiedViaSchema,
  })
  .strict();
export type ProductIdentity = z.infer<typeof ProductIdentitySchema>;

export const LabelRadiographySchema = RadiographySchema;
export type LabelRadiography = z.infer<typeof LabelRadiographySchema>;

export const GRADE_LABELS = [
  "Excelente",
  "Bueno",
  "Regular",
  "Malo",
  "Evitar",
  "Retiro activo",
  "Datos insuficientes",
] as const;
export const GradeLabelSchema = z.enum(GRADE_LABELS);
export type GradeLabel = z.infer<typeof GradeLabelSchema>;

export const ScoreBreakdownItemSchema = z
  .object({
    rule_id: z.string(),
    label: z.string(),
    dimension: z.enum(["nutrition", "ingredient", "radar", "bonus", "cap", "override"]),
    points: z.number().int(),
    evidence: z.string(),
  })
  .strict();
export type ScoreBreakdownItem = z.infer<typeof ScoreBreakdownItemSchema>;

export const DeterministicVerdictSchema = z
  .object({
    score_0_to_100: z.number().int().min(0).max(100).nullable(),
    grade_label: GradeLabelSchema,
    headline: z.string(),
    pros: z.array(z.string()),
    cons: z.array(z.string()),
    better_alternatives_tip: z.string(),
    score_breakdown: z.array(ScoreBreakdownItemSchema),
    is_provisional: z.boolean(),
    data_completeness: z.number().min(0).max(1),
    // v2.0
    profile_applied: z.boolean().default(false),
    profile_flags: ProfileRuleFlagsSchema.nullable(),
    context_override_applied: z.boolean().default(false),
    base_score_0_to_100: z.number().int().min(0).max(100).nullable(),
  })
  .strict();
export type DeterministicVerdict = z.infer<typeof DeterministicVerdictSchema>;

export const ScanResultSchema = z
  .object({
    scan_quality: ScanQualitySchema,
    product_identity: ProductIdentitySchema,
    label_radiography: LabelRadiographySchema,
    nutrition_analysis: NutritionAnalysisSchema,
    ingredients_audit: z.array(IngredientAuditSchema),
    global_intelligence: GlobalIntelligenceSchema,
    deterministic_verdict: DeterministicVerdictSchema,
  })
  .strict();
export type ScanResult = z.infer<typeof ScanResultSchema>;



