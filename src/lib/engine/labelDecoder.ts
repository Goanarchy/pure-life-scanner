import type { Confidence, ScanResult } from "@/lib/contracts/schemas";

export type LabelCategory =
  | "certification"
  | "promotion"
  | "seasonal"
  | "claim"
  | "origin"
  | "code"
  | "date"
  | "warning"
  | "manufacturer";

export type TrustLevel =
  | "official"
  | "third_party"
  | "regulatory"
  | "marketing"
  | "temporal"
  | "info";

export interface DecodedLabelItem {
  id: string;
  category: LabelCategory;
  categoryLabel: string;
  title: string;
  rawText: string;
  meaning: string;
  consumerTip: string;
  issuer: string | null;
  trust: TrustLevel;
  trustLabel: string;
  confidence: Confidence;
  extra?: string | null;
  sheetRef?:
    | { kind: "date"; index: number }
    | { kind: "code"; index: number }
    | { kind: "symbol"; index: number }
    | { kind: "callout"; index: number }
    | { kind: "warn"; index: number }
    | { kind: "mfr" };
}

type Lang = "es" | "en";

interface KnowledgeRule {
  test: RegExp;
  category?: LabelCategory;
  title: { es: string; en: string };
  meaning: { es: string; en: string };
  consumerTip: { es: string; en: string };
  issuer: string | null;
  trust: TrustLevel;
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

const TRUST_LABELS: Record<TrustLevel, { es: string; en: string }> = {
  official: { es: "Oficial", en: "Official" },
  third_party: { es: "Cert. externa", en: "3rd-party cert." },
  regulatory: { es: "Regulatorio", en: "Regulatory" },
  marketing: { es: "Marketing", en: "Marketing" },
  temporal: { es: "Temporal / Promo", en: "Temporal / Promo" },
  info: { es: "Informativo", en: "Info" },
};

export const CATEGORY_LABELS: Record<LabelCategory, { es: string; en: string }> = {
  certification: { es: "Certificación", en: "Certification" },
  promotion: { es: "Promoción", en: "Promotion" },
  seasonal: { es: "Época / Edición", en: "Seasonal / Edition" },
  claim: { es: "Reclamo", en: "Claim" },
  origin: { es: "Origen / Historia", en: "Origin / Story" },
  code: { es: "Código / Envase", en: "Code / Pack" },
  date: { es: "Fecha / Lote", en: "Date / Lot" },
  warning: { es: "Advertencia", en: "Warning" },
  manufacturer: { es: "Fabricante", en: "Manufacturer" },
};

/** Enciclopedia determinista de sellos, certificaciones, reclamos y notas de envase. */
const KNOWLEDGE_RULES: KnowledgeRule[] = [
  /* -------- Certificaciones oficiales y externas -------- */
  {
    test: /\b(usda\s*organic|organico certificado|certified organic|eu organic|euro hoja|bio)\b/,
    category: "certification",
    title: { es: "Certificación Orgánica", en: "Organic Certification" },
    meaning: {
      es: "Garantiza que la mayoría de los ingredientes agrícolas se produjeron sin pesticidas sintéticos prohibidos, fertilizantes químicos ni organismos genéticamente modificados.",
      en: "Certifies that most agricultural ingredients were produced without prohibited synthetic pesticides, chemical fertilizers, or GMOs.",
    },
    consumerTip: {
      es: "Orgánico no siempre significa saludable: un snack o jugo orgánico igual puede tener mucha azúcar añadida o calorías.",
      en: "Organic does not automatically mean healthy: an organic snack or juice can still be high in added sugar or calories.",
    },
    issuer: "USDA / EU Organic",
    trust: "official",
  },
  {
    test: /\bnon[-\s]?gmo\b/,
    category: "certification",
    title: { es: "Non-GMO Project Verified", en: "Non-GMO Project Verified" },
    meaning: {
      es: "Sello de verificación externa que audita trazabilidad y pruebas para confirmar que el producto cumple el estándar de no usar ingredientes transgénicos.",
      en: "Independent verification program auditing traceability and testing to confirm compliance with non-GMO standards.",
    },
    consumerTip: {
      es: "Es una auditoría de proceso agrícola, no una calificación nutricional del producto.",
      en: "It verifies agricultural sourcing, not the nutritional quality of the food.",
    },
    issuer: "Non-GMO Project",
    trust: "third_party",
  },
  {
    test: /\b(kosher|kasher|pareve|parve|ou[-\s]?d|ok\s*kosher|circle\s*u)\b/,
    category: "certification",
    title: { es: "Certificación Kosher", en: "Kosher Certification" },
    meaning: {
      es: "Indica que ingredientes, utensilios y proceso fueron supervisados bajo leyes dietéticas judías (Pareve = sin carne ni lácteos; D = lácteo).",
      en: "Indicates ingredients, equipment, and processing were supervised under Jewish dietary laws (Pareve = no meat/dairy; D = dairy).",
    },
    consumerTip: {
      es: "Útil también para detectar si un producto tiene lácteos ('D') o equipos compartidos ('DE'), aunque no sustituye la alerta de alérgenos.",
      en: "Helpful for spotting dairy ('D') or dairy equipment ('DE'), though it does not replace official allergen warnings.",
    },
    issuer: "OU / OK / Star-K",
    trust: "third_party",
  },
  {
    test: /\bhalal\b/,
    category: "certification",
    title: { es: "Certificación Halal", en: "Halal Certification" },
    meaning: {
      es: "Asegura que los ingredientes y la producción cumplen las normas dietéticas islámicas (sin alcohol ni derivados porcinos, sacrificio permitido).",
      en: "Confirms ingredients and production follow Islamic dietary laws (no alcohol or pork derivatives, approved sourcing).",
    },
    consumerTip: {
      es: "Es una garantía de cumplimiento religioso y trazabilidad de origen animal, no un puntaje de salud.",
      en: "Verifies religious compliance and animal-derived traceability, not a health score.",
    },
    issuer: "Certificadora Halal",
    trust: "third_party",
  },
  {
    test: /\b(fair\s*trade|comercio\s*justo)\b/,
    category: "certification",
    title: { es: "Comercio Justo (Fair Trade)", en: "Fair Trade Certified" },
    meaning: {
      es: "Certifica precios mínimos, condiciones laborales más justas y fondos comunitarios para productores de cacao, café, azúcar o frutas.",
      en: "Certifies minimum prices, fairer labor standards, and community premiums for growers of cocoa, coffee, sugar, or fruit.",
    },
    consumerTip: {
      es: "Evalúa impacto social y ético en la cadena de suministro; revisa por aparte la tabla nutricional.",
      en: "Reflects ethical supply-chain standards; check the nutrition panel separately.",
    },
    issuer: "Fairtrade / Fair Trade USA",
    trust: "third_party",
  },
  {
    test: /\brainforest\s*alliance\b/,
    category: "certification",
    title: { es: "Rainforest Alliance", en: "Rainforest Alliance" },
    meaning: {
      es: "Sello de agricultura sostenible enfocado en proteger bosques, biodiversidad, derechos laborales y uso responsable del agua.",
      en: "Sustainable agriculture seal focused on protecting forests, biodiversity, worker rights, and water use.",
    },
    consumerTip: {
      es: "A veces aplica al ingrediente principal (ej. cacao o café) en un porcentaje específico; busca el asterisco explicativo en el reverso.",
      en: "Sometimes covers only a key ingredient (e.g. cocoa or coffee) by percentage; check the fine print on the back.",
    },
    issuer: "Rainforest Alliance",
    trust: "third_party",
  },
  {
    test: /\b(certified\s*gluten[-\s]?free|sin\s*gluten\s*certificado|celiac|gfco)\b/,
    category: "certification",
    title: { es: "Sin Gluten Certificado", en: "Certified Gluten-Free" },
    meaning: {
      es: "Un organismo externo audita que el producto contenga menos del límite legal de gluten (generalmente <20 ppm, o <10 ppm en GFCO).",
      en: "A third-party certifier verifies gluten stays below strict thresholds (typically <20 ppm, or <10 ppm under GFCO).",
    },
    consumerTip: {
      es: "Mucho más confiable para celíacos que un texto simple 'naturally gluten free' sin sello.",
      en: "Far more reliable for celiac safety than an uncertified 'naturally gluten free' phrase.",
    },
    issuer: "GFCO / FACE / FDA",
    trust: "third_party",
  },
  {
    test: /\b(certified\s*vegan|vegan\s*action|v[-\s]?label)\b/,
    category: "certification",
    title: { es: "Certificación Vegana", en: "Certified Vegan" },
    meaning: {
      es: "Asegura ausencia de ingredientes de origen animal (lácteos, huevo, miel, gelatina) y pruebas en animales según el estándar del sello.",
      en: "Verifies no animal-derived ingredients (dairy, egg, honey, gelatin) and no animal testing under the seal's standard.",
    },
    consumerTip: {
      es: "No garantiza ausencia de trazas por contaminación cruzada ni bajo nivel de procesamiento.",
      en: "Does not guarantee zero cross-contact traces or minimal processing.",
    },
    issuer: "Vegan Action / V-Label",
    trust: "third_party",
  },
  {
    test: /\b(b\s*corp|empresa\s*b)\b/,
    category: "certification",
    title: { es: "Empresa B Certificada (B Corp)", en: "Certified B Corporation" },
    meaning: {
      es: "Reconoce a la empresa matriz por estándares verificados de desempeño social, ambiental y transparencia corporativa.",
      en: "Recognizes the parent company for verified social, environmental, and governance transparency standards.",
    },
    consumerTip: {
      es: "Certifica a la compañía en general, no la calidad nutricional de este alimento en particular.",
      en: "Certifies the company as a whole, not the nutritional profile of this specific food.",
    },
    issuer: "B Lab",
    trust: "third_party",
  },
  {
    test: /\b(how2recycle|reciclaje|pet\s*1|hdpe\s*2|pp\s*5|alu\s*41|green\s*dot|punto\s*verde)\b/,
    category: "code",
    title: { es: "Instrucción de Reciclaje / Envase", en: "Recycling / Packaging Symbol" },
    meaning: {
      es: "Indica el tipo de material del empaque y si suele aceptarse en programas locales de reciclaje (separa tapa, bolsa interior o funda si lo indica).",
      en: "Identifies the packaging material and whether it is generally accepted by local recycling programs (check lid/pouch notes).",
    },
    consumerTip: {
      es: "El triángulo con número NO siempre significa que sea reciclable en tu ciudad; revisa 'Check Locally' o las guías de tu municipio.",
      en: "A chasing-arrows resin number does NOT always mean curbside recyclable; look for 'Check Locally' guidance.",
    },
    issuer: "How2Recycle / Sistema local",
    trust: "info",
  },
  {
    test: /\b(exceso\s+(en\s+)?(azucares|sodio|grasas|calorias)|alto\s+en|octogono|nutri[-\s]?score)\b/,
    category: "certification",
    title: { es: "Etiquetado Frontal Regulatorio", en: "Front-of-Pack Regulatory Label" },
    meaning: {
      es: "Sistema obligatorio u oficial de advertencia rápida (octógonos en Latinoamérica o Nutri-Score A–E en Europa) que resume excesos críticos de azúcar, sodio, grasas o calorías.",
      en: "Official quick-warning system (LatAm warning octagons or EU Nutri-Score A–E) summarizing critical excesses in sugar, sodium, fat, or calories.",
    },
    consumerTip: {
      es: "No sustituye la lista de ingredientes: un producto sin octógonos puede seguir teniendo edulcorantes o aditivos.",
      en: "Always pair with the ingredient list: a product without warning seals may still use sweeteners or additives.",
    },
    issuer: "Autoridad sanitaria",
    trust: "regulatory",
  },
  {
    test: /\b(bioengineered|be\s*food|bioingenieria)\b/,
    category: "code",
    title: { es: "Declaración de Bioingeniería (BE)", en: "Bioengineered (BE) Disclosure" },
    meaning: {
      es: "Aviso obligatorio en EE. UU. cuando un alimento contiene ingredientes derivados de cultivos genéticamente modificados detectables.",
      en: "Mandatory US disclosure indicating the food contains detectable ingredients from bioengineered (GMO) crops.",
    },
    consumerTip: {
      es: "En EE. UU. los ingredientes muy refinados (como aceites o azúcares) pueden estar exentos si no queda ADN detectable.",
      en: "Highly refined US ingredients (oils, sugars) can be exempt when no detectable modified DNA remains.",
    },
    issuer: "USDA AMS",
    trust: "regulatory",
  },
  {
    test: /\b(whole\s*grain|grano\s*entero|cereal\s*integral)\b/,
    category: "certification",
    title: { es: "Sello o mención de Grano Entero", en: "Whole Grain Stamp / Claim" },
    meaning: {
      es: "Destaca la presencia de cereales integrales (con salvado, germen y endospermo). El sello oficial 'Whole Grain Stamp' indica los gramos exactos por porción.",
      en: "Highlights whole-grain ingredients (bran, germ, endosperm). The official Whole Grain Stamp specifies exact grams per serving.",
    },
    consumerTip: {
      es: "Comprueba que un cereal integral sea el PRIMER ingrediente y que el azúcar no supere a la fibra.",
      en: "Verify a whole grain is the FIRST ingredient and check that sugar does not dwarf fiber.",
    },
    issuer: "Whole Grains Council",
    trust: "third_party",
  },

  /* -------- Ediciones especiales y notas de época -------- */
  {
    test: /\b(edicion\s+limitada|limited\s+edition|edicion\s+especial|special\s+edition|seasonal|de\s+temporada|temporal|only\s+for\s+a\s+limited\s+time)\b/,
    category: "seasonal",
    title: { es: "Edición Limitada / de Temporada", en: "Limited / Seasonal Edition" },
    meaning: {
      es: "Lanzamiento temporal producido solo durante una campaña o estación. Suele cambiar sabor, colores, tamaño o fórmula respecto a la versión clásica.",
      en: "Temporary release produced for a specific season or campaign. Flavor, dyes, pack size, or formula may differ from the regular version.",
    },
    consumerTip: {
      es: "Revisa ingredientes aunque conozcas la marca: las ediciones especiales suelen añadir colorantes o más azúcar.",
      en: "Always re-check ingredients even if you know the brand: seasonal editions frequently add extra dyes or sugar.",
    },
    issuer: null,
    trust: "temporal",
  },
  {
    test: /\b(halloween|spooky|navidad|christmas|holiday|pascua|easter|verano|summer|invierno|winter|otono|autumn|fall|pumpkin\s*spice|san\s*valentin|valentine|dia\s+de\s+muertos|aniversario|anniversary|retro|throwback|colab|collab)\b/,
    category: "seasonal",
    title: { es: "Nota Festiva o de Época", en: "Holiday / Seasonal Theme" },
    meaning: {
      es: "Diseño o variante temática vinculada a una festividad, estación o aniversario comercial. Es parte de la estrategia de temporada de la marca.",
      en: "Themed design or flavor tied to a holiday, season, or anniversary campaign as part of the brand's seasonal lineup.",
    },
    consumerTip: {
      es: "Los empaques festivos a menudo tienen menor contenido neto o distinto precio por gramo que el formato regular.",
      en: "Holiday packs often differ in net weight or price per gram compared to the everyday package.",
    },
    issuer: null,
    trust: "temporal",
  },

  /* -------- Promociones -------- */
  {
    test: /\b(\d+\s*%\s*(mas|more|extra|gratis|free)|bonus|2x1|gratis|free|value\s*pack|tamano\s+ahorro|family\s*size|sorteo|gana|win\b|sweepstakes|concurso|oferta|promo|cupon|coupon)\b/,
    category: "promotion",
    title: { es: "Promoción u Oferta Comercial", en: "Commercial Promotion / Offer" },
    meaning: {
      es: "Etiqueta promocional diseñada para incentivar la compra: cantidad extra, empaque grande, descuento, sorteo o código QR con premios.",
      en: "Promotional callout meant to encourage purchase: bonus quantity, larger pack, discount, sweepstakes, or prize QR code.",
    },
    consumerTip: {
      es: "Compara siempre el precio por 100 g/ml en el estante; un '20% más' suele compararse con un empaque más pequeño o antiguo.",
      en: "Always compare price per 100 g/ml on the shelf; '20% more' is often compared against a smaller pack size.",
    },
    issuer: null,
    trust: "temporal",
  },

  /* -------- Reclamos comerciales / marketing -------- */
  {
    test: /\b(natural|artesanal|artisan|casero|homemade|tradicional|clean|puro|pure|real\s+fruit|fruta\s+real)\b/,
    category: "claim",
    title: { es: "Reclamo de Marketing ('Natural' / 'Artesanal')", en: "Marketing Claim ('Natural' / 'Artisan')" },
    meaning: {
      es: "Frase publicitaria de frente de envase. En la mayoría de países no tiene una definición estricta equivalente a orgánico ni garantiza procesamiento mínimo.",
      en: "Front-of-pack advertising term. In most countries it has no strict legal definition equivalent to organic or minimally processed.",
    },
    consumerTip: {
      es: "Confía más en la lista de ingredientes y la tabla nutricional que en adjetivos como 'natural', 'artesanal' o 'hecho con fruta real'.",
      en: "Rely on the ingredient list and nutrition panel rather than words like 'natural', 'artisan', or 'made with real fruit'.",
    },
    issuer: null,
    trust: "marketing",
  },
  {
    test: /\b(sin\s+azucar\s+anadida|no\s+added\s+sugar|zero\s+sugar|sin\s+azucar|sugar\s*free|light|lite|diet|bajo\s+en\s+calorias|keto|low\s+carb)\b/,
    category: "claim",
    title: { es: "Reclamo Nutricional (Azúcar / Calorías)", en: "Nutrition Claim (Sugar / Calories)" },
    meaning: {
      es: "Afirma una reducción de azúcar, grasa o calorías frente a una versión estándar o la ausencia de azúcares añadidos.",
      en: "Claims reduced sugar, fat, or calories compared to a standard version, or no added sugars.",
    },
    consumerTip: {
      es: "'Sin azúcar añadida' aún puede tener azúcares naturales concentrados (jugos) y 'Zero/Light' suele usar edulcorantes artificiales o polioles.",
      en: "'No added sugar' may still hold concentrated natural sugars (juices), and 'Zero/Light' often relies on artificial sweeteners or polyols.",
    },
    issuer: "Regulado por FDA / UE",
    trust: "marketing",
  },
  {
    test: /\b(nueva\s+(formula|receta)|new\s+(recipe|formula)|mejorada|improved|alto\s+en\s+proteina|high\s+protein|fuente\s+de\s+fibra|source\s+of\s+fiber)\b/,
    category: "claim",
    title: { es: "Reclamo de Fórmula o Beneficio", en: "Formula / Benefit Claim" },
    meaning: {
      es: "Avisa sobre un cambio de receta o destaca un nutriente positivo (proteína, fibra) para diferenciar el producto en el anaquel.",
      en: "Flags a recipe change or spotlights a positive nutrient (protein, fiber) to stand out on the shelf.",
    },
    consumerTip: {
      es: "Cuando una marca dice 'Nueva fórmula', verifica si cambiaron azúcares, grasas o añadieron nuevos alérgenos.",
      en: "When a brand announces a 'New recipe', check if sugar, fat, or allergen statements changed.",
    },
    issuer: null,
    trust: "marketing",
  },
];

function matchRule(text: string): KnowledgeRule | null {
  const n = norm(text);
  for (const rule of KNOWLEDGE_RULES) {
    if (rule.test.test(n)) return rule;
  }
  return null;
}

function dateMeta(kind: ScanResult["label_radiography"]["dates_and_lots"][number]["kind"], lang: Lang) {
  const map: Record<typeof kind, { title: [string, string]; meaning: [string, string]; tip: [string, string]; trust: TrustLevel }> = {
    best_by: {
      title: ["Consumir preferentemente antes de", "Best By Date"],
      meaning: [
        "Indica hasta cuándo el fabricante estima la mejor calidad, sabor y textura. No siempre es una fecha de caducidad sanitaria estricta.",
        "Indicates how long the manufacturer expects peak flavor and texture. It is generally a quality date, not a strict food-safety cutoff.",
      ],
      tip: [
        "En alimentos secos bien sellados suele haber margen de calidad; revisa olor, color y sello antes de descartar.",
        "Shelf-stable foods often remain safe past this date if sealed properly; inspect smell, color, and packaging.",
      ],
      trust: "info",
    },
    use_by: {
      title: ["Fecha límite de uso", "Use By Date"],
      meaning: [
        "Último día recomendado por seguridad y calidad en productos perecederos o refrigerados.",
        "Last recommended date for safety and peak quality on perishable or refrigerated items.",
      ],
      tip: [
        "No consumas alimentos perecederos después de esta fecha, especialmente lácteos, carnes o preparados frescos.",
        "Do not consume perishable foods past this date, especially dairy, meat, or fresh prepared items.",
      ],
      trust: "regulatory",
    },
    expiration: {
      title: ["Fecha de caducidad", "Expiration Date"],
      meaning: [
        "Marca el límite legal o de seguridad alimentaria definido por el fabricante.",
        "Marks the safety or shelf-life cutoff defined by the manufacturer.",
      ],
      tip: [
        "Si ya venció, lo más seguro es desecharlo; en fórmulas infantiles es estrictamente obligatorio respetarla.",
        "When expired, discard it; for infant formula and sensitive products this date must be strictly followed.",
      ],
      trust: "regulatory",
    },
    manufacture: {
      title: ["Fecha de fabricación", "Manufacture Date"],
      meaning: ["Día en que se elaboró este lote.", "Day this batch was manufactured."],
      tip: ["Útil para saber qué tan fresco es un producto recién salido de planta.", "Helps gauge overall freshness from production."],
      trust: "info",
    },
    packaging: {
      title: ["Fecha de envasado", "Packaging Date"],
      meaning: ["Día en que se selló el envase.", "Day the package was sealed."],
      tip: ["Sirve como referencia de trazabilidad junto al código de lote.", "Used as a traceability marker alongside the lot code."],
      trust: "info",
    },
    lot_code: {
      title: ["Código de lote (TLC)", "Lot / Batch Code (TLC)"],
      meaning: [
        "Identificador único de la tanda de producción. Es el dato clave que usan FDA y las marcas para ubicar retiros de mercado.",
        "Unique production-batch identifier. This is the exact code FDA and brands use to identify recalled units.",
      ],
      tip: [
        "Si alguna vez aparece una alerta sanitaria para esta marca, compara este código exacto antes de preocuparte.",
        "If a safety recall appears for this brand, match this exact code before discarding or worrying.",
      ],
      trust: "regulatory",
    },
    plant_code: {
      title: ["Código de planta", "Plant / Facility Code"],
      meaning: ["Identifica la fábrica específica donde se procesó o envasó el producto.", "Identifies the exact factory where the food was processed or packed."],
      tip: ["Complementa al lote para confirmar si una unidad pertenece a un retiro oficial.", "Pairs with the lot code to confirm official recall coverage."],
      trust: "regulatory",
    },
    time_code: {
      title: ["Hora de producción", "Production Time Code"],
      meaning: ["Sello horario interno de línea de envasado.", "Internal bottling or packaging line timestamp."],
      tip: ["Sirve para trazabilidad exacta de incidentes en una hora específica de producción.", "Helps pinpoint exact production windows in quality checks."],
      trust: "info",
    },
    other: {
      title: ["Marca de fecha o código", "Date / Code Stamp"],
      meaning: ["Marca impresa en tinta/láser usada para frescura o control de calidad.", "Inkjet or laser stamp used for freshness or quality tracking."],
      tip: ["Guarda una foto si necesitas reportar un defecto al fabricante.", "Keep a photo if you ever need to contact the manufacturer about quality."],
      trust: "info",
    },
  };
  const m = map[kind];
  const idx = lang === "es" ? 0 : 1;
  return { title: m.title[idx], meaning: m.meaning[idx], tip: m.tip[idx], trust: m.trust };
}

function codeMeta(codeType: ScanResult["label_radiography"]["regulatory_and_deposit_codes"][number]["code_type"], raw: string, lang: Lang) {
  const es = lang === "es";
  const matched = matchRule(raw);
  if (matched) {
    return {
      title: matched.title[lang],
      meaning: matched.meaning[lang],
      tip: matched.consumerTip[lang],
      issuer: matched.issuer,
      trust: matched.trust,
    };
  }
  switch (codeType) {
    case "deposit":
      return {
        title: es ? "Reembolso / Depósito de envase" : "Container Deposit Code",
        meaning: es
          ? "Indica que pagaste un pequeño depósito reembolsable (ej. 5¢ o 10¢) al comprar este envase en ciertos estados."
          : "Shows a small refundable deposit (e.g. 5¢ or 10¢) applies to this container in listed states.",
        tip: es
          ? "Puedes recuperar ese dinero entregando el envase vacío en centros de reciclaje o máquinas participantes."
          : "You can reclaim that deposit by returning the empty container to participating recycling centers.",
        issuer: "CalRecycle / Estatal",
        trust: "regulatory" as TrustLevel,
      };
    case "inspection_mark":
    case "establishment_code":
      return {
        title: es ? "Sello de Inspección / Establecimiento" : "Inspection / Establishment Mark",
        meaning: es
          ? "Código oficial de la planta procesadora supervisada por la autoridad alimentaria (ej. USDA EST)."
          : "Official code identifying a processing facility inspected by food-safety regulators (e.g. USDA EST).",
        tip: es
          ? "Permite verificar el origen industrial exacto del producto y su trazabilidad ante retiros."
          : "Lets you verify the exact production plant and cross-check recall notices.",
        issuer: "USDA / FSIS / FDA",
        trust: "official" as TrustLevel,
      };
    case "qr_or_smartlabel":
      return {
        title: es ? "Código QR / SmartLabel" : "QR / SmartLabel Code",
        meaning: es
          ? "Enlace digital del envase que puede llevar a información extendida (ingredientes, alérgenos, BE) o a una promoción."
          : "On-pack QR link leading either to extended transparency info (ingredients, allergens, BE) or a marketing promo.",
        tip: es
          ? "Antes de escanearlo, revisa si es un enlace oficial de SmartLabel o un sorteo que pide tus datos."
          : "Check whether it leads to official SmartLabel data or a promo asking for personal info.",
        issuer: null,
        trust: "info" as TrustLevel,
      };
    case "recycling_code":
      return {
        title: es ? "Símbolo de Reciclaje" : "Recycling Code",
        meaning: es
          ? "Identifica el material del envase para separarlo correctamente en reciclaje."
          : "Identifies the packaging material for proper sorting and recycling.",
        tip: es
          ? "Revisa la aceptación local: algunos plásticos flexibles requieren punto limpio especial."
          : "Check local rules: flexible films often need specialized drop-off points.",
        issuer: null,
        trust: "info" as TrustLevel,
      };
    default:
      return {
        title: es ? "Código interno o regulatorio" : "Internal / Regulatory Code",
        meaning: es
          ? "Identificador impreso por la marca o exigido por normativa local para control de envase o distribución."
          : "Identifier printed by the brand or required locally for pack tracking or distribution.",
        tip: es
          ? "Útil para identificar la versión exacta del empaque ante atención al cliente."
          : "Useful when referencing the exact pack version with customer support.",
        issuer: null,
        trust: "info" as TrustLevel,
      };
  }
}

function warningMeta(kind: ScanResult["label_radiography"]["warnings_and_storage"][number]["kind"], lang: Lang) {
  const es = lang === "es";
  const map: Record<typeof kind, { title: string; meaning: string; tip: string; trust: TrustLevel }> = {
    allergen_contains: {
      title: es ? "Contiene (Alérgeno obligatorio)" : "Contains (Mandatory Allergen)",
      meaning: es
        ? "Declaración legal obligatoria de alérgenos presentes intencionalmente como ingrediente."
        : "Legally required statement listing allergens intentionally present as ingredients.",
      tip: es
        ? "Si tienes alergia a cualquiera de los nombrados, evita este producto por completo."
        : "If you are allergic to any listed item, avoid this product completely.",
      trust: "official",
    },
    allergen_may_contain: {
      title: es ? "Puede contener (Trazas)" : "May Contain (Cross-contact)",
      meaning: es
        ? "Aviso preventivo de posible contaminación cruzada por compartir línea o planta con otros alérgenos."
        : "Precautionary warning of potential cross-contact from shared lines or facilities.",
      tip: es
        ? "Importante para alergias severas o anafilaxia; es un aviso voluntario pero relevante."
        : "Critical for severe allergies or anaphylaxis; precautionary but worth heeding.",
      trust: "regulatory",
    },
    storage: {
      title: es ? "Conservación" : "Storage Instructions",
      meaning: es
        ? "Condiciones ideales de temperatura, humedad o sellado para mantener la inocuidad y frescura."
        : "Recommended temperature, dryness, or resealing instructions to preserve safety and freshness.",
      tip: es
        ? "Seguir esto evita oxidación, humedad o crecimiento bacteriano prematuro."
        : "Following this prevents spoilage, moisture loss, or premature bacterial growth.",
      trust: "info",
    },
    safety_warning: {
      title: es ? "Advertencia de seguridad" : "Safety Warning",
      meaning: es
        ? "Aviso específico para prevenir riesgos (atragantamiento, temperatura, grupos sensibles)."
        : "Specific notice to prevent risks (choking, heat, sensitive groups).",
      tip: es
        ? "Léelo especialmente si el producto será consumido por niños pequeños o adultos mayores."
        : "Pay extra attention when serving young children or seniors.",
      trust: "regulatory",
    },
    caffeine: {
      title: es ? "Aviso de cafeína" : "Caffeine Notice",
      meaning: es
        ? "Advierte sobre contenido estimulante (cafeína o guaraná)."
        : "Flags stimulant content such as caffeine or guarana.",
      tip: es
        ? "Evítalo en niños, embarazo o cerca de la hora de dormir según sensibilidad."
        : "Limit for children, pregnancy, or close to bedtime depending on sensitivity.",
      trust: "regulatory",
    },
    sweetener_warning: {
      title: es ? "Aviso sobre edulcorantes" : "Sweetener Warning",
      meaning: es
        ? "Nota regulatoria frecuente sobre polioles (efecto laxante), aspartamo (fenilalanina) o no apto para niños."
        : "Common regulatory notice for polyols (laxative effect), aspartame (phenylalanine), or child suitability.",
      tip: es
        ? "Revisa la lista de ingredientes para ver qué edulcorante exacto se utilizó."
        : "Check the ingredient list to see which specific sweetener was used.",
      trust: "regulatory",
    },
    usage: {
      title: es ? "Modo de uso" : "Directions for Use",
      meaning: es
        ? "Instrucciones de preparación o consumo recomendadas por el fabricante."
        : "Preparation or serving directions recommended by the manufacturer.",
      tip: es
        ? "Prepararlo distinto a lo indicado puede cambiar el aporte nutricional real por porción."
        : "Preparing differently can alter the actual nutrition per serving.",
      trust: "info",
    },
    other: {
      title: es ? "Nota del envase" : "Label Notice",
      meaning: es
        ? "Advertencia o nota adicional impresa por la marca o exigida en la etiqueta."
        : "Additional warning or printed notice on the package.",
      tip: es
        ? "Léela junto al resto de la radiografía para tener el contexto completo."
        : "Read alongside the rest of the label breakdown for full context.",
      trust: "info",
    },
  };
  return map[kind];
}

function editorialFallback(kind: NonNullable<ScanResult["label_radiography"]["editorial_and_promos"]>[number]["kind"], lang: Lang) {
  const es = lang === "es";
  const map: Record<typeof kind, { category: LabelCategory; title: string; meaning: string; tip: string; trust: TrustLevel }> = {
    promotion: {
      category: "promotion",
      title: es ? "Promoción u oferta en envase" : "On-pack Promotion",
      meaning: es
        ? "Frase promocional orientada a ventas (cantidad extra, sorteo, descuento o empaque especial)."
        : "Sales-oriented callout (bonus size, sweepstakes, discount, or promo pack).",
      tip: es
        ? "Compara siempre el precio por unidad (100 g/ml) antes de asumir que ahorras."
        : "Always compare unit price (per 100 g/ml) before assuming savings.",
      trust: "temporal",
    },
    seasonal_or_edition: {
      category: "seasonal",
      title: es ? "Edición especial / Nota de época" : "Seasonal / Special Edition",
      meaning: es
        ? "Lanzamiento temporal por festividad, temporada o campaña especial de la marca."
        : "Limited-run release tied to a holiday, season, or special campaign.",
      tip: es
        ? "Las ediciones de temporada suelen variar colorantes, sabor o azúcar respecto al producto regular."
        : "Seasonal runs often tweak colors, flavor, or sugar vs. the everyday version.",
      trust: "temporal",
    },
    marketing_claim: {
      category: "claim",
      title: es ? "Reclamo comercial del frente" : "Front-of-pack Marketing Claim",
      meaning: es
        ? "Frase destacada por la marca para resaltar una cualidad atractiva del producto."
        : "Brand-highlighted phrase emphasizing a selling point on the front of the pack.",
      tip: es
        ? "No equivale a una certificación independiente; confírmalo siempre en nutrición e ingredientes."
        : "Not the same as an independent certification; always verify against nutrition & ingredients.",
      trust: "marketing",
    },
    origin_or_story: {
      category: "origin",
      title: es ? "Origen o historia de marca" : "Origin / Brand Story",
      meaning: es
        ? "Referencia a tradición, año de fundación o país/región asociada al estilo de la receta."
        : "Reference to heritage, founding year, or regional style associated with the recipe.",
      tip: es
        ? "'Receta estilo italiano' o 'Desde 1952' no garantiza necesariamente que se haya fabricado en ese país."
        : "'Italian-style recipe' or 'Since 1952' does not necessarily guarantee where this pack was made.",
      trust: "marketing",
    },
    other: {
      category: "claim",
      title: es ? "Nota destacada en la etiqueta" : "Notable Label Callout",
      meaning: es
        ? "Elemento informativo o editorial impreso en el empaque fuera de la tabla nutricional."
        : "Informational or editorial note printed on the package outside the nutrition panel.",
      tip: es
        ? "Mantente atento a si aporta un dato regulatorio real o solo un mensaje publicitario."
        : "Note whether it provides factual regulatory info or a promotional message.",
      trust: "info",
    },
  };
  return map[kind];
}

/**
 * Decodifica, separa y explica todos los elementos de la etiqueta de un ScanResult.
 * También detecta notas de época, promociones o certificaciones presentes en el
 * nombre/variante cuando el producto viene de una consulta por código de barras.
 */
export function decodeLabel(result: ScanResult, lang: Lang): DecodedLabelItem[] {
  const r = result.label_radiography;
  const items: DecodedLabelItem[] = [];
  const seenText = new Set<string>();
  const es = lang === "es";

  const pushUnique = (item: DecodedLabelItem) => {
    const key = `${item.category}|${norm(item.rawText)}`;
    if (seenText.has(key)) return;
    seenText.add(key);
    items.push(item);
  };

  // 1. Certificaciones y sellos
  r.symbols_and_certifications.forEach((s, index) => {
    const probe = `${s.name_raw} ${s.raw_text ?? ""}`;
    const rule = matchRule(probe);
    const cat: LabelCategory = rule?.category ?? "certification";
    const trust: TrustLevel = rule?.trust ?? (s.basis === "ambiguous" ? "info" : "third_party");
    pushUnique({
      id: `sym-${index}`,
      category: cat,
      categoryLabel: CATEGORY_LABELS[cat][lang],
      title: rule ? rule.title[lang] : s.name_raw,
      rawText: s.raw_text ? `${s.name_raw} · "${s.raw_text}"` : s.name_raw,
      meaning: rule
        ? rule.meaning[lang]
        : es
          ? "Sello o símbolo visible en el envase. Verifica el logotipo exacto para confirmar si pertenece a una certificadora oficial."
          : "Seal or symbol visible on the pack. Verify the exact logo to confirm whether it belongs to an official certifier.",
      consumerTip: rule
        ? rule.consumerTip[lang]
        : es
          ? "Algunos logotipos son creados por la propia marca y no implican auditoría externa."
          : "Some icons are brand-created badges and do not imply third-party auditing.",
      issuer: rule?.issuer ?? null,
      trust,
      trustLabel: TRUST_LABELS[trust][lang],
      confidence: s.confidence,
      extra: s.basis,
      sheetRef: { kind: "symbol", index },
    });
  });

  // 2. Promociones, ediciones de época, reclamos comerciales e historia
  (r.editorial_and_promos ?? []).forEach((p, index) => {
    const rule = matchRule(p.raw_text);
    const fb = editorialFallback(p.kind, lang);
    const cat: LabelCategory = fb.category;
    const trust: TrustLevel = rule?.trust ?? fb.trust;
    pushUnique({
      id: `callout-${index}`,
      category: cat,
      categoryLabel: CATEGORY_LABELS[cat][lang],
      title: rule ? rule.title[lang] : fb.title,
      rawText: p.raw_text,
      meaning: rule ? rule.meaning[lang] : fb.meaning,
      consumerTip: rule ? rule.consumerTip[lang] : fb.tip,
      issuer: rule?.issuer ?? null,
      trust,
      trustLabel: TRUST_LABELS[trust][lang],
      confidence: p.confidence,
      sheetRef: { kind: "callout", index },
    });
  });

  // 3. Códigos regulatorios, depósito y reciclaje
  r.regulatory_and_deposit_codes.forEach((c, index) => {
    const meta = codeMeta(c.code_type, c.raw_text, lang);
    pushUnique({
      id: `code-${index}`,
      category: "code",
      categoryLabel: CATEGORY_LABELS.code[lang],
      title: meta.title,
      rawText: c.raw_text,
      meaning: meta.meaning,
      consumerTip: meta.tip,
      issuer: c.jurisdiction ?? meta.issuer,
      trust: meta.trust,
      trustLabel: TRUST_LABELS[meta.trust][lang],
      confidence: c.confidence,
      extra: c.jurisdiction,
      sheetRef: { kind: "code", index },
    });
  });

  // 4. Fechas y lotes
  r.dates_and_lots.forEach((d, index) => {
    const meta = dateMeta(d.kind, lang);
    pushUnique({
      id: `date-${index}`,
      category: "date",
      categoryLabel: CATEGORY_LABELS.date[lang],
      title: meta.title,
      rawText: d.raw_text,
      meaning: meta.meaning,
      consumerTip: meta.tip,
      issuer: d.kind === "lot_code" || d.kind === "plant_code" ? "FSMA 204 / Trazabilidad" : null,
      trust: meta.trust,
      trustLabel: TRUST_LABELS[meta.trust][lang],
      confidence: d.confidence,
      extra: d.parsed_value,
      sheetRef: { kind: "date", index },
    });
  });

  // 5. Advertencias, alérgenos y conservación
  r.warnings_and_storage.forEach((w, index) => {
    const meta = warningMeta(w.kind, lang);
    pushUnique({
      id: `warn-${index}`,
      category: "warning",
      categoryLabel: CATEGORY_LABELS.warning[lang],
      title: meta.title,
      rawText: w.raw_text,
      meaning: meta.meaning,
      consumerTip: meta.tip,
      issuer: w.kind === "allergen_contains" ? (es ? "Declaración legal" : "Legal disclosure") : null,
      trust: meta.trust,
      trustLabel: TRUST_LABELS[meta.trust][lang],
      confidence: w.confidence,
      sheetRef: { kind: "warn", index },
    });
  });

  // 6. Fabricante / origen
  const m = r.manufacturer_info;
  if (m.name || m.raw_text || m.country) {
    pushUnique({
      id: "mfr-0",
      category: "manufacturer",
      categoryLabel: CATEGORY_LABELS.manufacturer[lang],
      title: m.name ?? (es ? "Fabricante o distribuidor" : "Manufacturer / Distributor"),
      rawText: m.raw_text ?? [m.name, m.address, m.country].filter(Boolean).join(" · "),
      meaning: es
        ? "Identifica a la empresa responsable de fabricar, importar o distribuir este envase."
        : "Identifies the company responsible for manufacturing, importing, or distributing this pack.",
      consumerTip: es
        ? "Nota la diferencia entre 'Hecho en' (país de fabricación) y 'Distribuido por' (oficina comercial)."
        : "Notice the difference between 'Made in' (production country) and 'Distributed by' (headquarters).",
      issuer: m.country,
      trust: "info",
      trustLabel: TRUST_LABELS.info[lang],
      confidence: m.confidence,
      extra: m.website ?? m.phone ?? null,
      sheetRef: { kind: "mfr" },
    });
  }

  // 7. Detección inteligente desde título/variante (útil para escaneos por código de barras)
  const identityText = [result.product_identity.name, result.product_identity.variant].filter(Boolean).join(" · ");
  if (identityText) {
    const nId = norm(identityText);
    for (const rule of KNOWLEDGE_RULES) {
      const mMatch = nId.match(rule.test);
      if (!mMatch) continue;
      const cat = rule.category ?? "claim";
      if (items.some((it) => it.category === cat && it.title === rule.title[lang])) continue;
      pushUnique({
        id: `id-rule-${items.length}`,
        category: cat,
        categoryLabel: CATEGORY_LABELS[cat][lang],
        title: rule.title[lang],
        rawText: mMatch[0].trim(),
        meaning: rule.meaning[lang],
        consumerTip: rule.consumerTip[lang],
        issuer: rule.issuer,
        trust: rule.trust,
        trustLabel: TRUST_LABELS[rule.trust][lang],
        confidence: "medium",
      });
    }
  }

  return items;
}
