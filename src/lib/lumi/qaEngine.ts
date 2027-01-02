import type { ProfileRuleFlags, ScanResult } from "@/lib/contracts/schemas";
import type { NavKey } from "@/components/BottomNav";
import type { BasketItem } from "@/components/Supermarket";
import type { HistoryRecord } from "@/lib/client/history";
import { decodeLabel } from "@/lib/engine/labelDecoder";
import { resultTitle } from "@/lib/client/nutritionView";

export interface LumiAction {
  label: string;
  kind:
    | "open_breakdown"
    | "open_camera"
    | "open_profile"
    | "open_cart"
    | "open_recipes"
    | "open_demo"
    | "replace_item";
  payload?: string;
}

export const NUTRITION_TIPS: { es: string; en: string }[] = [
  {
    es: "Los ingredientes se listan de mayor a menor peso: si el azúcar está entre los 3 primeros, es el protagonista.",
    en: "Ingredients are ordered by weight: if sugar is in the top 3, it's a main component.",
  },
  {
    es: "Compara siempre por 100 g/ml, no por 'porción': las marcas suelen achicar la porción para bajar los números.",
    en: "Always compare per 100 g/ml instead of per serving: brands often shrink servings to lower numbers.",
  },
  {
    es: "Un buen atajo en cereales y panes: busca al menos 3 g de fibra por porción y menos de 5–6 g de azúcar añadida.",
    en: "Quick cereal & bread rule: aim for at least 3 g of fiber per serving and under 5–6 g of added sugar.",
  },
  {
    es: "Revisa el sodio en salsas, sopas y snacks: más de 600 mg por 100 g ya se considera alto.",
    en: "Watch sodium in sauces, soups, and snacks: above 600 mg per 100 g is considered high.",
  },
  {
    es: "'Natural' o 'Artesanal' en el frente es marketing; los sellos verificados (Orgánico, Kosher, Non-GMO) sí se auditan.",
    en: "'Natural' or 'Artisan' on the front is marketing; verified seals (Organic, Kosher, Non-GMO) are audited.",
  },
  {
    es: "Combinar proteína + fibra (ej. yogur natural con avena o frutos secos) mantiene la saciedad por mucho más tiempo.",
    en: "Pairing protein + fiber (e.g. plain yogurt with oats or nuts) keeps you fuller much longer.",
  },
  {
    es: "Ojo con los edulcorantes y polioles en productos 'Zero': no suman azúcar, pero pueden causar molestias digestivas en exceso.",
    en: "Check polyols & sweeteners in 'Zero' foods: no sugar, but high amounts can cause digestive discomfort.",
  },
  {
    es: "Las ediciones de temporada suelen cambiar receta o colorantes; revísalas aunque conozcas la versión clásica.",
    en: "Seasonal editions often change recipes or food dyes; re-check even if you know the classic version.",
  },
];

export interface LumiQAItem {
  id: string;
  question: string;
  answer: string;
  action?: LumiAction;
  category?: string; // used for XP/badge tracking
}

export interface LumiQAContext {
  nav: NavKey;
  result: ScanResult | null;
  needPhotoAngle: string | null;
  basket: BasketItem[];
  history: HistoryRecord[];
  profileFlags: ProfileRuleFlags | null;
  lang: "es" | "en";
}

/**
 * Motor determinista y 100% offline de preguntas contextuales de Lumi.
 * Responde usando datos reales de la pantalla actual (sin llamadas extra a IA).
 */
export function buildLumiQuestions(ctx: LumiQAContext): LumiQAItem[] {
  const es = ctx.lang === "es";
  const items: LumiQAItem[] = [];

  if (ctx.result) {
    const r = ctx.result;
    const v = r.deterministic_verdict;
    const score = v.score_0_to_100;
    const decoded = decodeLabel(r, ctx.lang);

    // 1. Puntaje explicado
    const pos = v.score_breakdown.filter((b) => b.points > 0).slice(0, 2);
    const neg = v.score_breakdown.filter((b) => b.points < 0).slice(0, 2);
    const deltaNote =
      v.profile_applied && v.base_score_0_to_100 !== null && score !== null && v.base_score_0_to_100 !== score
        ? es
          ? ` Tu perfil ajustó el puntaje de ${v.base_score_0_to_100} → ${score}.`
          : ` Your profile adjusted the score from ${v.base_score_0_to_100} → ${score}.`
        : "";
    items.push({
      id: "why-score",
      question: es ? "¿Por qué tiene este puntaje?" : "Why this score?",
      answer:
        score === null
          ? es
            ? "Aún faltan datos de nutrición o ingredientes para calcular un puntaje firme. Toma una foto clara de la tabla."
            : "Nutrition or ingredient data is still missing for a firm score. Snap a clear photo of the panel."
          : es
            ? `${resultTitle(r)} obtuvo ${score}/100 (${v.grade_label}).${deltaNote} ${pos.length ? `Suma: ${pos.map((x) => `${x.label} (+${x.points})`).join(", ")}.` : ""} ${neg.length ? `Resta: ${neg.map((x) => `${x.label} (${x.points})`).join(", ")}.` : ""}`.trim()
            : `${resultTitle(r)} scored ${score}/100 (${v.grade_label}).${deltaNote} ${pos.length ? `Plus: ${pos.map((x) => `${x.label} (+${x.points})`).join(", ")}.` : ""} ${neg.length ? `Minus: ${neg.map((x) => `${x.label} (${x.points})`).join(", ")}.` : ""}`.trim(),
      action: { label: es ? "Ver desglose completo" : "See full breakdown", kind: "open_breakdown" },
    });

    // 2. Sellos vs marketing / promos / época
    const certs = decoded.filter((d) => d.trust === "official" || d.trust === "third_party" || d.trust === "regulatory");
    const hype = decoded.filter((d) => d.trust === "marketing" || d.trust === "temporal");
    if (decoded.length > 0) {
      items.push({
        id: "label-meaning",
        question: es ? "¿Qué sellos son reales y qué es promo?" : "Real seals vs. promos?",
        answer: es
          ? `Detecté ${certs.length} elemento(s) oficial/regulatorio (${certs.slice(0, 2).map((c) => c.title).join(", ") || "ninguno"}) y ${hype.length} reclamo(s)/promo/época (${hype.slice(0, 2).map((h) => h.title).join(", ") || "ninguno"}). Abre la pestaña Etiqueta para ver cada uno explicado.`
          : `Found ${certs.length} official/regulatory item(s) (${certs.slice(0, 2).map((c) => c.title).join(", ") || "none"}) and ${hype.length} marketing/promo/seasonal item(s) (${hype.slice(0, 2).map((h) => h.title).join(", ") || "none"}). Check the Label tab for every explanation.`,
        category: hype.length > 0 ? "claim" : "certification",
      });
    }

    // 3. Alérgenos y perfil
    const flags = ctx.profileFlags;
    const activeRules: string[] = [];
    if (flags?.allergenFlags.length) activeRules.push(...flags.allergenFlags);
    if (flags?.strictSodium) activeRules.push(es ? "sodio estricto" : "strict sodium");
    if (flags?.strictAddedSugar) activeRules.push(es ? "azúcar estricta" : "strict sugar");
    if (flags?.isChild) activeRules.push(es ? "perfil infantil" : "child profile");
    if (flags?.isPregnant) activeRules.push(es ? "embarazo" : "pregnancy");
    const allergenOverride = v.score_breakdown.find((b) => b.dimension === "override" && b.rule_id.includes("ALLERGEN"));
    items.push({
      id: "profile-check",
      question: es ? "¿Cómo encaja con mi perfil?" : "How does it fit my profile?",
      answer: allergenOverride
        ? es
          ? `⚠️ ${allergenOverride.label}: ${allergenOverride.evidence}. Evítalo si eres alérgico.`
          : `⚠️ ${allergenOverride.label}: ${allergenOverride.evidence}. Avoid if allergic.`
        : activeRules.length === 0
          ? es
            ? "Aún no tienes alergias o condiciones activas. Configúralas en Perfil para que revise cada producto por ti."
            : "No allergies or conditions are active yet. Set them in Profile so I can check every product for you."
          : es
            ? `Revisé tus reglas (${activeRules.join(", ")}). ${v.profile_applied ? "Se aplicaron ajustes personalizados en el veredicto." : "No hubo penalizaciones extra para tu perfil."}`
            : `Checked your rules (${activeRules.join(", ")}). ${v.profile_applied ? "Custom adjustments were applied to the verdict." : "No extra penalties triggered for your profile."}`,
      action: { label: es ? "Abrir Perfil" : "Open Profile", kind: "open_profile" },
    });

    // 4. Radar de seguridad
    const recalls = r.global_intelligence.active_recalls.length;
    const bans = r.global_intelligence.banned_or_restricted_countries.length;
    items.push({
      id: "safety-check",
      question: es ? "¿Hay retiros o restricciones?" : "Any recalls or bans?",
      answer:
        recalls > 0 || bans > 0
          ? es
            ? `Encontré ${recalls} retiro(s) activo(s) y ${bans} restricción(es)/prohibición(es). Verifica el código de lote en la pestaña Alertas.`
            : `Found ${recalls} active recall(s) and ${bans} restriction(s)/ban(s). Check the lot code under the Alerts tab.`
          : es
            ? "Sin retiros ni restricciones oficiales reportadas para este producto en las fuentes consultadas."
            : "No official recalls or restrictions reported for this product in the checked sources.",
      category: "radar",
    });

    return items;
  }

  if (ctx.nav === "cart") {
    const sorted = [...ctx.basket].sort((a, b) => (a.score ?? 999) - (b.score ?? 999));
    if (ctx.basket.length === 0) {
      return [
        {
          id: "cart-empty",
          question: es ? "¿Cómo funciona el carrito?" : "How does the cart work?",
          answer: es
            ? "Agrega productos que escanees y te mostraré el promedio real de azúcar, sodio y aditivos, ordenando primero lo que conviene cambiar."
            : "Add scanned items and I'll calculate your real sugar, sodium, and additive balance, sorting the best swaps to the top.",
          action: { label: es ? "Escanear producto" : "Scan product", kind: "open_camera" },
        },
      ];
    }
    const worst = sorted[0];
    const scores = ctx.basket.map((i) => i.score).filter((s): s is number => s !== null);
    const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
    items.push({
      id: "cart-swap",
      question: es ? "¿Qué cambio primero?" : "What should I swap first?",
      answer: es
        ? `${worst.title} (${worst.score ?? "—"}/100) es tu prioridad #1 de reemplazo${worst.harmful > 0 ? ` por ${worst.harmful} aditivo(s) en alerta` : ""}. Si lo cambias por uno de 75 pts, tu promedio sube.`
        : `${worst.title} (${worst.score ?? "—"}/100) is your #1 swap priority${worst.harmful > 0 ? ` due to ${worst.harmful} flagged additive(s)` : ""}. Swapping it for a 75-pt option lifts your average.`,
      action: { label: es ? "Reemplazar ahora" : "Replace now", kind: "replace_item", payload: worst.id },
    });
    items.push({
      id: "cart-avg",
      question: es ? "¿Cómo va mi compra?" : "How's my basket doing?",
      answer: es
        ? `Tienes ${ctx.basket.length} producto(s) con promedio ${avg ?? "—"}/100. ${avg !== null && avg >= 70 ? "¡Va muy equilibrada!" : "Un par de cambios rápidos la llevan arriba de 70."}`
        : `You have ${ctx.basket.length} item(s) averaging ${avg ?? "—"}/100. ${avg !== null && avg >= 70 ? "Looking very balanced!" : "A couple of quick swaps lift it past 70."}`,
    });
    return items;
  }

  if (ctx.nav === "history") {
    const scored = ctx.history.map((h) => h.result.es.deterministic_verdict.score_0_to_100).filter((s): s is number => s !== null);
    const avg = scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null;
    return [
      {
        id: "hist-summary",
        question: es ? "¿Cómo va mi tendencia?" : "How's my trend?",
        answer:
          scored.length === 0
            ? es
              ? "Aún no hay escaneos guardados. ¡Hagamos el primero!"
              : "No scans saved yet. Let's do your first one!"
            : es
              ? `Tienes ${ctx.history.length} escaneo(s) con promedio de ${avg ?? "—"}/100. Todo se guarda solo en tu teléfono.`
              : `You have ${ctx.history.length} scan(s) averaging ${avg ?? "—"}/100. Everything stays privately on your phone.`,
        action: scored.length === 0 ? { label: es ? "Escanear" : "Scan", kind: "open_camera" } : undefined,
      },
    ];
  }

  // Home / Profile
  return [
    {
      id: "scan-tips",
      question: es ? "¿Cómo consigo un mejor escaneo?" : "Tips for a crisp scan?",
      answer: es
        ? "Buena luz sin reflejos, etiqueta plana y encuadrada. Puedes usar el código de barras para resultados al instante o tomar foto para leer sellos, promos y tabla completa."
        : "Good glare-free light, flat label, centered frame. Use barcode lookup for instant data, or snap a photo to read seals, promos, and full nutrition.",
      action: { label: es ? "Abrir cámara" : "Open camera", kind: "open_camera" },
    },
    {
      id: "label-help",
      question: es ? "¿Qué detectas en una etiqueta?" : "What can you read on labels?",
      answer: es
        ? "Nutrición, ingredientes, certificaciones oficiales (Orgánico, Kosher, Non-GMO), promociones ('20% más'), ediciones de época (Navidad, Halloween), lotes, reciclaje y alertas FDA."
        : "Nutrition, ingredients, official seals (Organic, Kosher, Non-GMO), promos ('20% more'), seasonal editions (Holiday, Halloween), lot codes, recycling, and FDA recalls.",
      action: { label: es ? "Probar ejemplo" : "Try demo", kind: "open_demo" },
    },
    {
      id: "profile-tips",
      question: es ? "¿Para qué sirve mi perfil?" : "Why set up my profile?",
      answer: es
        ? "Ajusto las reglas a tus alergias, diabetes, hipertensión, embarazo o niños — solo con banderas anónimas en tu dispositivo."
        : "I tune rules to your allergies, diabetes, hypertension, pregnancy, or kids — using anonymous flags stored on your device.",
      action: { label: es ? "Ir a Perfil" : "Go to Profile", kind: "open_profile" },
    },
  ];
}
