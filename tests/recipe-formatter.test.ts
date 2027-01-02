import { describe, expect, it } from "vitest";
import {
  cleanTitle,
  computeRecipeProbability,
  dedupeIngredients,
  formatMeasure,
  formatSteps,
  normalizeHttpsImage,
  trimBackground,
} from "@/lib/recipes/formatter";

describe("recipe formatter engine", () => {
  it("limpia títulos, medidas en ES/EN y URLs de foto a HTTPS", () => {
    expect(cleanTitle("CHICKEN TERIYAKI  BOWL...")).toBe("Chicken Teriyaki Bowl");
    expect(formatMeasure("2 tbs", "es")).toBe("2 cda");
    expect(formatMeasure("1 tsp", "es")).toBe("1 cdta");
    expect(formatMeasure("1/2 cup", "es")).toBe("1/2 taza");
    expect(formatMeasure("to taste", "es")).toBe("al gusto");
    expect(normalizeHttpsImage("http://example.com/dish.jpg")).toBe("https://example.com/dish.jpg");
    expect(normalizeHttpsImage("javascript:alert(1)")).toBeNull();
  });

  it("deduplica ingredientes y limpia pasos de preparación", () => {
    const ings = dedupeIngredients(
      [
        { name: "garlic", measure: "2 cloves" },
        { name: "Garlic ", measure: "1 clove" },
        { name: "null", measure: "" },
        { name: "olive oil", measure: "1 tbsp" },
      ],
      "es",
    );
    expect(ings).toHaveLength(2);
    expect(ings[0]).toEqual({ name: "Garlic", measure: "2 diente(s)" });
    expect(ings[1]).toEqual({ name: "Olive oil", measure: "1 cda" });

    const steps = formatSteps("STEP 1: Chop the garlic\r\n2. Heat oil in pan\n\n3) Simmer gently for ten minutes");
    expect(steps).toEqual([
      "Chop the garlic.",
      "Heat oil in pan.",
      "Simmer gently for ten minutes.",
    ]);
  });

  it("recorta background por oración y calcula probabilidad ponderada", () => {
    const longText = "Esta es una receta tradicional muy antigua de la costa mediterránea. Se prepara desde hace siglos en celebraciones familiares. Hoy se disfruta en todo el mundo.";
    const trimmed = trimBackground(longText, 95);
    expect(trimmed?.endsWith(".")).toBe(true);
    expect(trimmed!.length).toBeLessThanOrEqual(95);

    const high = computeRecipeProbability({
      matchPct: 90,
      isVegetarianOrSeafood: true,
      caloriesPerServing: 410,
      rating: 4.8,
      isNewCuisine: true,
      isExcluded: false,
    });
    const low = computeRecipeProbability({
      matchPct: 10,
      isVegetarianOrSeafood: false,
      caloriesPerServing: 900,
      rating: 3.1,
      isNewCuisine: false,
      isExcluded: true,
    });
    expect(high.probabilityPct).toBeGreaterThan(low.probabilityPct);
    expect(high.probabilityPct).toBeLessThanOrEqual(99);
    expect(low.probabilityPct).toBeGreaterThanOrEqual(12);
  });
});
