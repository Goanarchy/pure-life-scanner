import { describe, expect, it } from "vitest";
import { getTodaysMeals, nextDateForWeekday, todayIso, type PlannedMeal } from "@/lib/recipes/mealPlan";
import type { RecipeProfile } from "@/lib/recipes/engine";

const sampleRecipe: RecipeProfile = {
  id: "52772",
  title: "Teriyaki Chicken Casserole",
  country: "Japón",
  flag: "🇯🇵",
  category: "Chicken",
  imageUrl: "https://www.themealdb.com/images/media/meals/wvpsxx1468256321.jpg",
  background: "Test background",
  prepTime: "30 min",
  prepMinutes: 30,
  servings: "4",
  difficulty: "Media",
  caloriesPerServing: 420,
  rating: 4.8,
  isVegetarian: false,
  sourceName: "TheMealDB",
  sourceUrl: null,
  videoUrl: "https://www.youtube.com/watch?v=4aZr5hZXP_s",
  ingredients: [{ name: "Chicken", measure: "500 g", have: true }],
  missingToShow: [],
  showMissingRuleApplied: false,
  matchPct: 100,
  probabilityPct: 92,
  instructions: ["Cook chicken."],
  tags: [],
};

describe("weekly meal planner", () => {
  it("calcula correctamente la próxima fecha para un día de la semana", () => {
    // 2027-01-01 es viernes (getDay() === 5)
    const friday = new Date(2027, 0, 1);
    expect(todayIso(friday)).toBe("2027-01-01");
    expect(nextDateForWeekday(5, friday)).toBe("2027-01-01"); // hoy viernes
    expect(nextDateForWeekday(6, friday)).toBe("2027-01-02"); // sábado
    expect(nextDateForWeekday(0, friday)).toBe("2027-01-03"); // domingo
    expect(nextDateForWeekday(1, friday)).toBe("2027-01-04"); // próximo lunes
  });

  it("filtra únicamente las comidas programadas para hoy", () => {
    const friday = new Date(2027, 0, 1);
    const list: PlannedMeal[] = [
      { id: "2027-01-01:lunch", date: "2027-01-01", mealType: "lunch", recipe: sampleRecipe, createdAt: 1 },
      { id: "2027-01-02:dinner", date: "2027-01-02", mealType: "dinner", recipe: sampleRecipe, createdAt: 2 },
    ];
    const todays = getTodaysMeals(list, friday);
    expect(todays).toHaveLength(1);
    expect(todays[0].mealType).toBe("lunch");
  });
});
