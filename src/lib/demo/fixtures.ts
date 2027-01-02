import {
  emptyNutrientPanel,
  type NutrientKey,
  type NutrientPanel,
  type VisualExtraction,
} from "@/lib/contracts/schemas";
import type { Bi } from "@/lib/engine/lexicon";
import type { RawRadarItem } from "@/lib/engine/radarTypes";

/**
 * Muestras DEMO claramente etiquetadas. No son productos reales ni resultados
 * de búsqueda en vivo: permiten probar todo el pipeline (UI + motor determinista)
 * sin claves de IA. La UI muestra una cinta "DEMO" siempre que se usan.
 */

function panel(values: Partial<Record<NutrientKey, number | null>>): NutrientPanel {
  return { ...emptyNutrientPanel(), ...values };
}

const EU_1333_URL = "https://eur-lex.europa.eu/eli/reg/2008/1333/oj";
const WHO_HEALTHY_URL = "https://www.who.int/news-room/fact-sheets/detail/healthy-diet";

const demoGranola: VisualExtraction = {
  scan_quality: {
    confidence: "high",
    needs_additional_photo: false,
    additional_photo_reason: null,
    requested_angle: null,
  },
  product_identity: {
    brand: "Andes Harvest",
    name: "Granola Integral Almendras & Chía",
    variant: "Original",
    category: "Granola",
    barcode: "7891000000017",
    net_content: "340 g (8.5 porciones)",
    verified_via: "label",
  },
  label_radiography: {
    dates_and_lots: [
      { kind: "best_by", raw_text: "VENCE 15 SEP 2027", parsed_value: "2027-09-15", confidence: "high" },
      { kind: "lot_code", raw_text: "L-2741-B", parsed_value: null, confidence: "high" },
    ],
    regulatory_and_deposit_codes: [
      { code_type: "deposit", raw_text: "CA CRV", jurisdiction: "California, EE. UU.", confidence: "medium" },
    ],
    symbols_and_certifications: [
      { name_raw: "Non-GMO Project Verified", raw_text: "NON-GMO PROJECT VERIFIED", confidence: "high", basis: "readable_text" },
      { name_raw: "How2Recycle", raw_text: null, confidence: "medium", basis: "recognized_symbol" },
    ],
    editorial_and_promos: [
      { kind: "seasonal_or_edition", raw_text: "Cosecha de otoño · Edición limitada", confidence: "high" },
      { kind: "marketing_claim", raw_text: "Hecho con miel pura y avena integral", confidence: "high" },
      { kind: "origin_or_story", raw_text: "Receta familiar desde 2018", confidence: "medium" },
    ],
    warnings_and_storage: [
      {
        kind: "allergen_contains",
        raw_text: "Contains: almonds, oats (gluten). May contain traces of other tree nuts.",
        confidence: "high",
      },
      { kind: "storage", raw_text: "Store in a cool, dry place. Reseal after opening.", confidence: "high" },
    ],
    manufacturer_info: {
      raw_text: "Andes Harvest Foods · 1200 Valley Rd, Boulder, CO 80301, USA · andesharvest.example",
      name: "Andes Harvest Foods",
      address: "1200 Valley Rd, Boulder, CO 80301",
      country: "USA",
      phone: null,
      website: "andesharvest.example",
      confidence: "high",
    },
    traceability: {
      lot_code: "L-2741-B",
      plant_code: null,
      pack_date: null,
      best_by_date: "2027-09-15",
      gtin_gs1: "07891000000017",
    },
  },
  nutrition_label: {
    serving_size_raw: "40 g (1/2 taza)",
    servings_per_container_raw: "8.5",
    basis_unit: "g",
    panel_basis: "per_serving",
    panel_values: panel({
      energy_kcal: 190,
      energy_kj: 795,
      total_fat_g: 9,
      saturated_fat_g: 1.5,
      trans_fat_g: 0,
      cholesterol_mg: 0,
      sodium_mg: 60,
      total_carbohydrate_g: 23,
      dietary_fiber_g: 4,
      total_sugars_g: 6,
      added_sugars_g: 5,
      protein_g: 5,
      calcium_mg: 40,
      iron_mg: 1.8,
    }),
    other_nutrients: [
      { name_raw: "Calcium", amount_raw: "40 mg", percent_dv_raw: "4%" },
      { name_raw: "Iron", amount_raw: "1.8 mg", percent_dv_raw: "10%" },
    ],
    panel_complete: true,
    confidence: "high",
  },
  ingredients_raw: [
    "Whole grain oats",
    "Almonds",
    "Chia seeds",
    "Honey",
    "Sunflower oil",
    "Natural flavors",
    "Cinnamon",
    "Salt",
  ],
  ingredients_list_complete: true,
};

const demoGranolaRadar: RawRadarItem[] = [
  {
    category: "study",
    sentiment: "positive",
    date: "2020-04-29",
    sourceName: "WHO — Healthy diet (hoja informativa)",
    sourceUrl: WHO_HEALTHY_URL,
    matchLevel: "not_applicable",
    curated: false,
    text: {
      es: {
        title: "OMS: los cereales integrales forman parte de una dieta saludable",
        summary:
          "La hoja informativa de la OMS sobre alimentación saludable incluye los cereales integrales entre los componentes básicos de una dieta equilibrada.",
        deepDive:
          "La OMS recomienda cereales integrales junto con frutas, verduras, legumbres y frutos secos. Es un dato de contexto general sobre el ingrediente principal (avena integral), no un estudio específico de esta marca. Elemento de radar de demostración.",
      },
      en: {
        title: "WHO: whole grains are part of a healthy diet",
        summary:
          "WHO's healthy diet fact sheet lists whole grains among the basic components of a balanced diet.",
        deepDive:
          "WHO recommends whole grains alongside fruit, vegetables, legumes and nuts. This is general context about the main ingredient (whole grain oats), not a study of this brand. Demo radar item.",
      },
    },
  },
];

const demoCola: VisualExtraction = {
  scan_quality: {
    confidence: "high",
    needs_additional_photo: false,
    additional_photo_reason: null,
    requested_angle: null,
  },
  product_identity: {
    brand: "Fizz Lab",
    name: "Tropical Pop",
    variant: "Sabor tropical",
    category: "Bebida carbonatada",
    barcode: "7891000000024",
    net_content: "600 ml",
    verified_via: "label",
  },
  label_radiography: {
    dates_and_lots: [
      { kind: "best_by", raw_text: "BEST BY 03/2027", parsed_value: "2027-03", confidence: "medium" },
      { kind: "lot_code", raw_text: "FL-90210", parsed_value: null, confidence: "high" },
    ],
    regulatory_and_deposit_codes: [
      { code_type: "deposit", raw_text: "ME-HI 5¢", jurisdiction: "Maine / Hawái, EE. UU.", confidence: "medium" },
    ],
    symbols_and_certifications: [
      { name_raw: "How2Recycle", raw_text: null, confidence: "medium", basis: "recognized_symbol" },
    ],
    editorial_and_promos: [
      { kind: "promotion", raw_text: "20% más contenido · Tamaño ahorro", confidence: "high" },
      { kind: "seasonal_or_edition", raw_text: "Edición Verano Tropical", confidence: "high" },
      { kind: "marketing_claim", raw_text: "Sabor natural y artificial", confidence: "medium" },
    ],
    warnings_and_storage: [
      { kind: "storage", raw_text: "Store in a cool, dry place. Serve chilled.", confidence: "high" },
      { kind: "other", raw_text: "Not recommended for children.", confidence: "medium" },
    ],
    manufacturer_info: {
      raw_text: "Fizz Lab Beverages · 88 Citrus Ave, Tampa, FL 33602, USA",
      name: "Fizz Lab Beverages",
      address: "88 Citrus Ave, Tampa, FL 33602",
      country: "USA",
      phone: null,
      website: null,
      confidence: "high",
    },
    traceability: {
      lot_code: "FL-90210",
      plant_code: null,
      pack_date: null,
      best_by_date: "2027-03",
      gtin_gs1: "07891000000024",
    },
  },
  nutrition_label: {
    serving_size_raw: "355 ml (1 lata)",
    servings_per_container_raw: "about 1.7",
    basis_unit: "ml",
    panel_basis: "per_100",
    panel_values: panel({
      energy_kcal: 43,
      energy_kj: 180,
      total_fat_g: 0,
      saturated_fat_g: 0,
      trans_fat_g: 0,
      sodium_mg: 12,
      total_carbohydrate_g: 10.8,
      dietary_fiber_g: 0,
      total_sugars_g: 10.8,
      added_sugars_g: 10.8,
      protein_g: 0,
    }),
    other_nutrients: [],
    panel_complete: true,
    confidence: "high",
  },
  ingredients_raw: [
    "Carbonated water",
    "High fructose corn syrup",
    "Citric acid",
    "Natural flavors",
    "Sodium benzoate",
    "Tartrazine (E102)",
    "Allura Red AC (E129)",
    "Ascorbic acid",
  ],
  ingredients_list_complete: true,
};

const demoColaRadar: RawRadarItem[] = [
  {
    category: "study",
    sentiment: "negative",
    date: "2010-07-20",
    sourceName: "Regulation (EC) No 1333/2008 (UE)",
    sourceUrl: EU_1333_URL,
    matchLevel: "not_applicable",
    curated: false,
    text: {
      es: {
        title: "UE: advertencia obligatoria para mezclas de colorantes con efecto sobre la atención infantil",
        summary:
          "El Reglamento 1333/2008 exige etiquetar los alimentos con E102, E104, E110, E122, E124 o E129 con una advertencia sobre actividad y atención en niños.",
        deepDive:
          "La advertencia se basa en el estudio de Southampton sobre mezclas de colorantes y benzoato de sodio. No es una prohibición: los colorantes siguen autorizados en la UE con esa declaración obligatoria. Elemento de radar de demostración.",
      },
      en: {
        title: "EU: mandatory warning for colour mixes affecting children's attention",
        summary:
          "Regulation 1333/2008 requires foods containing E102, E104, E110, E122, E124 or E129 to carry a warning about activity and attention in children.",
        deepDive:
          "The warning is based on the Southampton study on colour mixtures and sodium benzoate. It is not a ban: the colours remain authorised in the EU with that mandatory declaration. Demo radar item.",
      },
    },
  },
];

export interface DemoFixture {
  id: string;
  title: Bi;
  subtitle: Bi;
  extraction: VisualExtraction;
  radarItems: RawRadarItem[];
  radarNotes: Bi[];
  radarFactor: 0 | 0.5 | 1;
}

export const DEMO_FIXTURES: DemoFixture[] = [
  {
    id: "granola",
    title: { es: "Granola integral con almendras y chía", en: "Whole grain granola with almonds & chia" },
    subtitle: {
      es: "Etiqueta completa y legible · muestra un producto bien formulado con matices.",
      en: "Complete, legible label · shows a well-formulated product with nuances.",
    },
    extraction: demoGranola,
    radarItems: demoGranolaRadar,
    radarNotes: [
      {
        es: "Radar de demostración: datos precargados, no una búsqueda en vivo. No hay retiros oficiales asociados a esta marca ficticia.",
        en: "Demo radar: bundled data, not a live search. There are no official recalls associated with this fictional brand.",
      },
    ],
    radarFactor: 1,
  },
  {
    id: "soda",
    title: { es: "Refresco tropical con colorantes artificiales", en: "Tropical soda with artificial colours" },
    subtitle: {
      es: "Etiqueta por 100 ml · muestra azúcares, advertencia de colorantes y tope por múltiples alertas.",
      en: "Per-100 ml label · shows sugars, colour warning and multi-flag hard cap.",
    },
    extraction: demoCola,
    radarItems: demoColaRadar,
    radarNotes: [
      {
        es: "Radar de demostración: datos precargados, no una búsqueda en vivo. La restricción de colorantes proviene del glosario versionado.",
        en: "Demo radar: bundled data, not a live search. The colour restriction comes from the versioned lexicon.",
      },
    ],
    radarFactor: 1,
  },
];

export const DEMO_BY_ID: ReadonlyMap<string, DemoFixture> = new Map(DEMO_FIXTURES.map((f) => [f.id, f]));


