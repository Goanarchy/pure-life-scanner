/**
 * Mapeo bilingüe (ES/EN) de productos de supermercado a ingredientes culinarios
 * canónicos compatibles con TheMealDB y nuestro motor de coincidencia ≤15%.
 */

export interface MappedIngredient {
  canonical: string; // Inglés para TheMealDB (ej. "chicken", "oats", "chocolate")
  aliases: string[];
}

const INGREDIENT_DICT: MappedIngredient[] = [
  { canonical: "chicken", aliases: ["pollo", "chicken", "pechuga", "muslo"] },
  { canonical: "beef", aliases: ["res", "carne", "beef", "steak", "bistec", "molida"] },
  { canonical: "pork", aliases: ["cerdo", "pork", "tocino", "bacon", "jamon", "ham"] },
  { canonical: "salmon", aliases: ["salmon"] },
  { canonical: "tuna", aliases: ["atun", "tuna"] },
  { canonical: "shrimp", aliases: ["camaron", "camarones", "shrimp", "prawn", "gamba"] },
  { canonical: "egg", aliases: ["huevo", "huevos", "egg", "eggs"] },
  { canonical: "milk", aliases: ["leche", "milk", "dairy", "lacteo"] },
  { canonical: "cheese", aliases: ["queso", "cheese", "cheddar", "mozzarella", "parmesan", "parmesano", "feta"] },
  { canonical: "yogurt", aliases: ["yogur", "yogurt", "greek yogurt"] },
  { canonical: "butter", aliases: ["mantequilla", "butter"] },
  { canonical: "rice", aliases: ["arroz", "rice", "basmati", "jasmin", "jasmine"] },
  { canonical: "pasta", aliases: ["pasta", "spaghetti", "espagueti", "penne", "macaroni", "macarrones", "fideo", "noodle"] },
  { canonical: "bread", aliases: ["pan", "bread", "toast", "tostada", "baguette", "tortilla"] },
  { canonical: "oats", aliases: ["avena", "oat", "oats", "granola", "cereal"] },
  { canonical: "flour", aliases: ["harina", "flour", "trigo", "wheat"] },
  { canonical: "potato", aliases: ["papa", "patata", "potato", "potatoes"] },
  { canonical: "tomato", aliases: ["tomate", "tomato", "tomatoes", "salsa de tomate", "marinara"] },
  { canonical: "onion", aliases: ["cebolla", "onion"] },
  { canonical: "garlic", aliases: ["ajo", "garlic"] },
  { canonical: "avocado", aliases: ["aguacate", "palta", "avocado"] },
  { canonical: "lemon", aliases: ["limon", "lemon", "lime", "lima"] },
  { canonical: "orange", aliases: ["naranja", "orange"] },
  { canonical: "banana", aliases: ["banano", "platano", "banana"] },
  { canonical: "apple", aliases: ["manzana", "apple"] },
  { canonical: "strawberry", aliases: ["fresa", "frutilla", "strawberry", "berries", "mora"] },
  { canonical: "chocolate", aliases: ["chocolate", "cacao", "cocoa", "m&m", "nutella", "brownie"] },
  { canonical: "almond", aliases: ["almendra", "almendras", "almond", "almonds"] },
  { canonical: "peanut", aliases: ["mani", "cacahuete", "peanut", "peanuts"] },
  { canonical: "honey", aliases: ["miel", "honey"] },
  { canonical: "beans", aliases: ["frijol", "frijoles", "alubia", "poroto", "bean", "beans", "black bean", "lenteja", "lentil"] },
  { canonical: "chickpeas", aliases: ["garbanzo", "garbanzos", "chickpea", "chickpeas", "hummus"] },
  { canonical: "corn", aliases: ["maiz", "elote", "choclo", "corn", "arepa"] },
  { canonical: "spinach", aliases: ["espinaca", "spinach"] },
  { canonical: "carrot", aliases: ["zanahoria", "carrot"] },
  { canonical: "mushroom", aliases: ["champinon", "hongo", "seta", "mushroom", "mushrooms"] },
  { canonical: "pepper", aliases: ["pimiento", "chile", "aji", "pepper", "bell pepper"] },
  { canonical: "olive oil", aliases: ["aceite de oliva", "olive oil", "aceite", "oil"] },
  { canonical: "coconut", aliases: ["coco", "coconut"] },
  { canonical: "coffee", aliases: ["cafe", "coffee", "espresso"] },
];

export const PANTRY_BASICS = new Set([
  "water",
  "salt",
  "pepper",
  "black pepper",
  "sugar",
  "olive oil",
  "vegetable oil",
  "oil",
]);

function normalize(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9&\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Extrae ingredientes culinarios canónicos desde los títulos de productos en el carrito. */
export function extractCartIngredients(titles: string[]): string[] {
  const found = new Set<string>();
  for (const title of titles) {
    const n = normalize(title);
    for (const entry of INGREDIENT_DICT) {
      if (entry.aliases.some((alias) => n.includes(alias))) {
        found.add(entry.canonical);
      }
    }
  }
  return [...found];
}

/** Verifica si un ingrediente de receta está cubierto por el carrito o básicos de despensa. */
export function ingredientMatchesCart(recipeIngredient: string, cartCanonical: string[]): boolean {
  const n = normalize(recipeIngredient);
  if (!n) return true;
  if (PANTRY_BASICS.has(n)) return true;
  for (const basic of PANTRY_BASICS) {
    if (n === basic || n.endsWith(` ${basic}`)) return true;
  }
  for (const c of cartCanonical) {
    if (n.includes(c)) return true;
    const entry = INGREDIENT_DICT.find((e) => e.canonical === c);
    if (entry && entry.aliases.some((a) => n.includes(a))) return true;
  }
  return false;
}

/** Regla estricta del usuario: solo marca faltantes si representan ≤ 15% del total. */
export function evaluateIngredientMatch(
  recipeIngredients: { name: string; measure: string }[],
  cartCanonical: string[],
): {
  matched: { name: string; measure: string }[];
  missing: { name: string; measure: string }[];
  matchPct: number;
  missingRatio: number;
  showMissing: boolean;
} {
  const clean = recipeIngredients.filter((i) => i.name.trim().length > 0);
  const total = Math.max(1, clean.length);
  const matched: { name: string; measure: string }[] = [];
  const missing: { name: string; measure: string }[] = [];

  for (const item of clean) {
    if (ingredientMatchesCart(item.name, cartCanonical)) matched.push(item);
    else missing.push(item);
  }

  const missingRatio = missing.length / total;
  const matchPct = Math.round((matched.length / total) * 100);
  return {
    matched,
    missing,
    matchPct,
    missingRatio,
    showMissing: missing.length > 0 && missingRatio <= 0.15,
  };
}
