import { describe, expect, it } from "vitest";
import {
  evaluateIngredientMatch,
  extractCartIngredients,
  ingredientMatchesCart,
} from "@/lib/recipes/ingredientsMap";
import { computeSwapImprovement } from "@/lib/lumi/state";
import type { BasketItem } from "@/components/Supermarket";

describe("recipes ingredient matching (<=15% rule)", () => {
  it("mapea productos en español e inglés a ingredientes canónicos", () => {
    const mapped = extractCartIngredients([
      "Pechuga de Pollo Orgánica",
      "Arroz Basmati Integral",
      "Limón amarillo",
      "M&M's Milk Chocolate",
    ]);
    expect(mapped).toContain("chicken");
    expect(mapped).toContain("rice");
    expect(mapped).toContain("lemon");
    expect(mapped).toContain("chocolate");
  });

  it("reconoce básicos de despensa y solo marca faltantes cuando son <= 15%", () => {
    const cart = ["chicken", "rice", "garlic", "onion", "tomato", "lemon", "cheese"];
    expect(ingredientMatchesCart("Salt", cart)).toBe(true);
    expect(ingredientMatchesCart("Black pepper", cart)).toBe(true);

    // 7 ingredientes, 1 faltante -> 1/7 = 14.3% <= 15% -> showMissing = true
    const closeMatch = evaluateIngredientMatch(
      [
        { name: "Chicken breast", measure: "300g" },
        { name: "Rice", measure: "1 cup" },
        { name: "Garlic", measure: "2 cloves" },
        { name: "Onion", measure: "1" },
        { name: "Tomato", measure: "2" },
        { name: "Lemon", measure: "1" },
        { name: "Fresh basil", measure: "1 tbsp" },
      ],
      cart,
    );
    expect(closeMatch.missing).toHaveLength(1);
    expect(closeMatch.showMissing).toBe(true);
    expect(closeMatch.matchPct).toBe(86);

    // 5 ingredientes, 2 faltantes -> 40% > 15% -> showMissing = false
    const farMatch = evaluateIngredientMatch(
      [
        { name: "Chicken", measure: "300g" },
        { name: "Rice", measure: "1 cup" },
        { name: "Garlic", measure: "2 cloves" },
        { name: "Saffron", measure: "1 pinch" },
        { name: "Cardamom", measure: "2 pods" },
      ],
      cart,
    );
    expect(farMatch.missing).toHaveLength(2);
    expect(farMatch.showMissing).toBe(false);
  });
});

describe("swap improvement celebration metrics", () => {
  it("calcula deltas reales de puntaje, azúcar, sodio, grasa saturada y aditivos + estrellas", () => {
    const bad: BasketItem = {
      id: "1", title: "Refresco X", score: 34, grade: "Evitar", thumb: null, ts: 1,
      sugars: 14, sodium: 45, satfat: 0, beneficial: 0, harmful: 3, ingredients: 8,
    };
    const good: BasketItem = {
      id: "2", title: "Agua con limón", score: 92, grade: "Excelente", thumb: null, ts: 2,
      sugars: 0, sodium: 5, satfat: 0, beneficial: 2, harmful: 0, ingredients: 3,
    };
    const imp = computeSwapImprovement(bad, good);
    expect(imp).not.toBeNull();
    expect(imp?.scoreDelta).toBe(58);
    expect(imp?.sugarDelta).toBe(-14);
    expect(imp?.sodiumDelta).toBe(-40);
    expect(imp?.harmfulDelta).toBe(-3);
    expect(imp?.starsEarned).toBe(4);

    // No celebra si el cambio empeora el puntaje
    expect(computeSwapImprovement(good, bad)).toBeNull();
  });
});
