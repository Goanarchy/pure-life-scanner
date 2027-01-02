import type { NutrientKey } from "@/lib/contracts/schemas";
import type { DictKey } from "@/lib/i18n/dictionary";

export type ResultTab = "nutrition" | "ingredients" | "radiography" | "radar";

export type RadarSection =
  | "active_recalls"
  | "banned_or_restricted_countries"
  | "lab_tests_and_studies"
  | "recent_news";

export type SheetState =
  | { kind: "ingredient"; index: number }
  | { kind: "nutrient"; key: NutrientKey }
  | { kind: "breakdown" }
  | { kind: "identity" }
  | { kind: "date"; index: number }
  | { kind: "code"; index: number }
  | { kind: "symbol"; index: number }
  | { kind: "callout"; index: number }
  | { kind: "warn"; index: number }
  | { kind: "mfr" }
  | { kind: "quality" }
  | { kind: "radar"; section: RadarSection; index: number }
  | { kind: "profile" };

export interface RadarSectionDef {
  key: RadarSection;
  titleKey: DictKey;
  emptyKey: DictKey;
  countKey: DictKey;
}

export const RADAR_SECTIONS: RadarSectionDef[] = [
  {
    key: "active_recalls",
    titleKey: "radar.recalls",
    emptyKey: "radar.none.recalls",
    countKey: "radar.none.recalls",
  },
  {
    key: "banned_or_restricted_countries",
    titleKey: "radar.restrictions",
    emptyKey: "radar.none.restrictions",
    countKey: "radar.none.restrictions",
  },
  {
    key: "lab_tests_and_studies",
    titleKey: "radar.studies",
    emptyKey: "radar.none.studies",
    countKey: "radar.none.studies",
  },
  {
    key: "recent_news",
    titleKey: "radar.news",
    emptyKey: "radar.none.news",
    countKey: "radar.none.news",
  },
];

export function radarSectionTitleKey(section: RadarSection): DictKey {
  const def = RADAR_SECTIONS.find((s) => s.key === section);
  return def ? def.titleKey : "radar.title";
}
