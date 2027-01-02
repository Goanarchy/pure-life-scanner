"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  Award,
  Tag,
  Sparkles,
  Megaphone,
  Landmark,
  QrCode,
  CalendarClock,
  AlertTriangle,
  Factory,
  Camera,
  ChevronRight,
  Info,
} from "lucide-react";
import { Button, Card, Chip } from "./UI";
import {
  CATEGORY_LABELS,
  decodeLabel,
  type DecodedLabelItem,
  type LabelCategory,
  type TrustLevel,
} from "@/lib/engine/labelDecoder";
import type { ScanResult } from "@/lib/contracts/schemas";
import type { SheetState } from "@/components/resultTypes";
import type { RequestPhotoEvent } from "@/lib/contracts/stream";
import { usePrefs } from "./providers";

interface LabelXRayTabProps {
  result: ScanResult;
  onOpenSheet: (sheet: SheetState) => void;
  onTakePhoto: (angle: RequestPhotoEvent["angle"] | null) => void;
  onExploreLabel?: (category: string) => void;
}

const CAT_META: Record<LabelCategory, { icon: typeof Award; color: string; bg: string }> = {
  certification: { icon: Award, color: "#42f58a", bg: "rgba(66,245,138,0.12)" },
  promotion: { icon: Tag, color: "#ffbf3d", bg: "rgba(255,191,61,0.12)" },
  seasonal: { icon: Sparkles, color: "#c084fc", bg: "rgba(192,132,252,0.14)" },
  claim: { icon: Megaphone, color: "#3dd6ff", bg: "rgba(61,214,255,0.12)" },
  origin: { icon: Landmark, color: "#9fd8c2", bg: "rgba(159,216,194,0.12)" },
  code: { icon: QrCode, color: "#67e8f9", bg: "rgba(103,232,249,0.12)" },
  date: { icon: CalendarClock, color: "#a5b4fc", bg: "rgba(165,180,252,0.12)" },
  warning: { icon: AlertTriangle, color: "#ff5e6b", bg: "rgba(255,94,107,0.12)" },
  manufacturer: { icon: Factory, color: "#8ab9a8", bg: "rgba(138,185,168,0.12)" },
};

const TRUST_CHIP: Record<TrustLevel, "success" | "info" | "warning" | "default"> = {
  official: "success",
  third_party: "success",
  regulatory: "warning",
  marketing: "info",
  temporal: "warning",
  info: "default",
};

export function LabelXRayTab({ result, onOpenSheet, onTakePhoto, onExploreLabel }: LabelXRayTabProps) {
  const { lang } = usePrefs();
  const es = lang === "es";
  const [filter, setFilter] = useState<LabelCategory | "all">("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const items = useMemo(() => decodeLabel(result, lang), [result, lang]);

  const counts = useMemo(() => {
    const map = new Map<LabelCategory, number>();
    for (const it of items) {
      map.set(it.category, (map.get(it.category) ?? 0) + 1);
    }
    return map;
  }, [items]);

  const categoriesPresent = useMemo(
    () => (Object.keys(CAT_META) as LabelCategory[]).filter((c) => (counts.get(c) ?? 0) > 0),
    [counts],
  );

  const visible = useMemo(
    () => (filter === "all" ? items : items.filter((it) => it.category === filter)),
    [items, filter],
  );

  const handleTap = (it: DecodedLabelItem) => {
    onExploreLabel?.(it.category);
    if (it.sheetRef) {
      onOpenSheet(it.sheetRef);
    } else {
      setExpandedId((prev) => (prev === it.id ? null : it.id));
    }
  };

  if (items.length === 0) {
    return (
      <Card style={{ padding: 28, textAlign: "center" }}>
        <Award size={44} style={{ color: "#8ab9a8", margin: "0 auto 12px" }} />
        <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)", margin: "0 0 6px" }}>
          {es ? "Sin sellos ni notas detectadas aún" : "No seals or label notes detected yet"}
        </h3>
        <p style={{ fontSize: 13, color: "#8ab9a8", lineHeight: 1.6, margin: "0 auto 16px", maxWidth: 320 }}>
          {es
            ? "Toma una foto clara del frente o reverso del empaque para separar y explicar certificaciones, promociones, ediciones de época, códigos y advertencias."
            : "Take a clear photo of the front or back of the pack to separate and explain certifications, promotions, seasonal notes, codes, and warnings."}
        </p>
        <Button
          variant="primary"
          size="sm"
          onClick={() => onTakePhoto("front_of_pack")}
          leftIcon={<Camera size={15} strokeWidth={2.2} />}
        >
          {es ? "Fotografiar frente" : "Photograph front"}
        </Button>
      </Card>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Summary Header */}
      <Card style={{ padding: 16 }}>
        <div className="pls-eyebrow" style={{ marginBottom: 4 }}>
          {es ? "Radiografía de la etiqueta" : "Label X-Ray"}
        </div>
        <div style={{ fontSize: 17, fontWeight: 740, color: "var(--ink)", marginBottom: 6 }}>
          {es
            ? `${items.length} elemento(s) separados y explicados`
            : `${items.length} element(s) separated and explained`}
        </div>
        <p style={{ fontSize: 12.5, lineHeight: 1.55, color: "#9fd8c2", margin: 0 }}>
          {es
            ? "Distingue entre sellos oficiales, certificaciones externas, reclamos de marketing, promociones y ediciones de temporada."
            : "Distinguish official seals, third-party certifications, marketing claims, promotions, and seasonal editions."}
        </p>

        {/* Category Filter Pills */}
        {categoriesPresent.length > 1 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
            <button
              type="button"
              onClick={() => setFilter("all")}
              style={{
                padding: "5px 11px",
                borderRadius: 9999,
                border: filter === "all" ? "1px solid var(--accent)" : "1px solid rgba(248,255,251,0.14)",
                background: filter === "all" ? "rgba(94,255,148,0.16)" : "rgba(255,255,255,0.04)",
                color: filter === "all" ? "#5eff94" : "#c4e4d8",
                fontSize: 11.5,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {es ? `Todo (${items.length})` : `All (${items.length})`}
            </button>
            {categoriesPresent.map((cat) => {
              const cm = CAT_META[cat];
              const active = filter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilter(cat)}
                  style={{
                    padding: "5px 11px",
                    borderRadius: 9999,
                    border: active ? `1px solid ${cm.color}` : "1px solid rgba(248,255,251,0.14)",
                    background: active ? cm.bg : "rgba(255,255,255,0.04)",
                    color: active ? cm.color : "#c4e4d8",
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {CATEGORY_LABELS[cat][lang]} ({counts.get(cat) ?? 0})
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {/* Separated Cards */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {visible.map((it, idx) => {
          const cm = CAT_META[it.category];
          const Icon = cm.icon;
          const isExpanded = expandedId === it.id;
          return (
            <motion.button
              key={it.id}
              type="button"
              onClick={() => handleTap(it)}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(idx * 0.03, 0.2) }}
              whileTap={{ scale: 0.985 }}
              style={{
                width: "100%",
                textAlign: "left",
                padding: "14px 15px",
                borderRadius: 20,
                background: "linear-gradient(160deg, rgba(255,255,255,0.065), rgba(255,255,255,0.025))",
                border: "1px solid rgba(248,255,251,0.09)",
                cursor: "pointer",
                display: "flex",
                gap: 12,
                alignItems: "flex-start",
              }}
            >
              <span
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 12,
                  background: cm.bg,
                  color: cm.color,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Icon size={18} strokeWidth={2.2} />
              </span>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
                  <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: cm.color }}>
                    {it.categoryLabel}
                  </span>
                  <Chip variant={TRUST_CHIP[it.trust]} size="sm">{it.trustLabel}</Chip>
                </div>

                <div style={{ fontSize: 14.5, fontWeight: 720, color: "#f8fffb", lineHeight: 1.3, marginBottom: 3 }}>
                  {it.title}
                </div>

                <div style={{ fontSize: 11.5, color: "#8ab9a8", fontStyle: "italic", marginBottom: 6, wordBreak: "break-word" }}>
                  “{it.rawText}”
                </div>

                <div style={{ fontSize: 12.5, lineHeight: 1.55, color: "#c4e4d8" }}>
                  {it.meaning}
                </div>

                {(isExpanded || !it.sheetRef) && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: "8px 10px",
                      borderRadius: 10,
                      background: "rgba(94,255,148,0.07)",
                      border: "1px solid rgba(94,255,148,0.18)",
                      fontSize: 12,
                      lineHeight: 1.5,
                      color: "#e6f5ee",
                      display: "flex",
                      gap: 7,
                      alignItems: "flex-start",
                    }}
                  >
                    <Info size={14} style={{ color: "#5eff94", flexShrink: 0, marginTop: 2 }} />
                    <span>{it.consumerTip}</span>
                  </div>
                )}

                {it.sheetRef && (
                  <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 8, fontSize: 11.5, fontWeight: 700, color: "#5eff94" }}>
                    {es ? "Ver consejo y detalles" : "See tip & details"}
                    <ChevronRight size={13} strokeWidth={2.5} />
                  </div>
                )}
              </div>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

export default LabelXRayTab;
