"use client";

import { AnimatePresence, motion } from "motion/react";
import { ChefHat, Play, X } from "lucide-react";
import type { PlannedMeal } from "@/lib/recipes/mealPlan";
import { usePrefs } from "@/components/providers";

export function TodayMealBanner({
  meal,
  onOpen,
  onDismiss,
}: {
  meal: PlannedMeal | null;
  onOpen: (meal: PlannedMeal) => void;
  onDismiss: () => void;
}) {
  const { lang } = usePrefs();
  const es = lang === "es";

  return (
    <AnimatePresence>
      {meal && (
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          style={{
            maxWidth: 720,
            width: "calc(100% - 24px)",
            margin: "10px auto 0",
            padding: "11px 12px",
            borderRadius: 18,
            background: "linear-gradient(135deg, rgba(19,58,44,0.95) 0%, rgba(11,34,26,0.95) 100%)",
            border: "1px solid rgba(94,255,148,0.45)",
            boxShadow: "0 12px 28px -12px rgba(0,0,0,0.55)",
            display: "flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={meal.recipe.imageUrl}
            alt={meal.recipe.title}
            style={{
              width: 50,
              height: 50,
              borderRadius: 12,
              objectFit: "cover",
              flexShrink: 0,
              border: "1px solid rgba(248,255,251,0.18)",
            }}
          />

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 10.5, fontWeight: 750, letterSpacing: "0.06em", textTransform: "uppercase", color: "#ffdf6b" }}>
              {es
                ? `Hoy hay ${meal.mealType === "lunch" ? "Almuerzo" : "Cena"} sabroso`
                : `Today's tasty ${meal.mealType === "lunch" ? "Lunch" : "Dinner"}`}
            </div>
            <div
              style={{
                fontSize: 13.5,
                fontWeight: 750,
                color: "#f8fffb",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {meal.recipe.flag} {meal.recipe.title}
            </div>
            <button
              type="button"
              onClick={() => onOpen(meal)}
              style={{
                marginTop: 4,
                padding: 0,
                border: "none",
                background: "transparent",
                color: "#5eff94",
                fontSize: 12,
                fontWeight: 750,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <ChefHat size={13} />
              {es ? "Ver receta y video" : "Open recipe & video"}
              <Play size={11} />
            </button>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label={es ? "Cerrar aviso" : "Dismiss"}
            style={{
              width: 28,
              height: 28,
              borderRadius: 9999,
              border: "none",
              background: "rgba(255,255,255,0.08)",
              color: "#c4e4d8",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <X size={14} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default TodayMealBanner;
