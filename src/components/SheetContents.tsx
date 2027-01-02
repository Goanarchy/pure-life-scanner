"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { ChevronDown, Info, ExternalLink } from "lucide-react";
import { usePrefs } from "@/components/providers";
import { Button, Card, Chip } from "./UI";
import { ProfilePanel } from "./ProfilePanel";
import type { SheetState } from "@/components/resultTypes";
import { RADAR_SECTIONS } from "@/components/resultTypes";
import type { ScanResult, IntelItem } from "@/lib/contracts/schemas";
import type { DictKey } from "@/lib/i18n/dictionary";
import { decodeLabel } from "@/lib/engine/labelDecoder";
import {
  nutrientLabelKey,
  nutrientUnit,
  resultTitle,
} from "@/lib/client/nutritionView";

type Translate = (key: DictKey, vars?: Record<string, string | number>) => string;

interface SheetContentsProps {
  sheet: SheetState;
  result: ScanResult;
  meta: unknown;
}

function Explain({ title, text }: { title: string; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Card style={{ padding: 0, overflow: "hidden" }}>
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          padding: "14px 16px",
          background: "transparent",
          border: "none",
          cursor: "pointer",
          color: "#f8fffb",
          font: "inherit",
          textAlign: "left",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 650 }}>
          <Info size={16} strokeWidth={2} style={{ color: "#5eff94" }} />
          {title}
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }} style={{ display: "flex" }}>
          <ChevronDown size={16} strokeWidth={2} style={{ color: "#8ab9a8" }} />
        </motion.span>
      </button>
      <motion.div
        initial={false}
        animate={{ height: open ? "auto" : 0, opacity: open ? 1 : 0 }}
        transition={{ duration: 0.2 }}
        style={{ overflow: "hidden" }}
      >
        <p style={{ padding: "0px 16px 16px", fontSize: 13, lineHeight: 1.7, color: "#c4e4d8", margin: 0 }}>{text}</p>
      </motion.div>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "baseline",
        justifyContent: "space-between",
        gap: 12,
        padding: "10px 0px",
        borderBottom: "1px solid rgba(248,255,251,0.08)",
      }}
    >
      <span style={{ fontSize: 12, fontWeight: 600, color: "#8ab9a8", letterSpacing: "0.04em" }}>{label}</span>
      <span style={{ fontSize: 14, fontWeight: 600, color: "#f8fffb", textAlign: "right" }}>{value}</span>
    </div>
  );
}

function formatDate(date: string, lang: string): string {
  try {
    const d = new Date(date.length <= 7 ? `${date}-01` : date);
    if (Number.isNaN(d.getTime())) return date;
    return d.toLocaleDateString(lang === "es" ? "es-ES" : "en-US", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return date;
  }
}

function SentimentChip({ sentiment }: { sentiment: IntelItem["sentiment"] }) {
  const variant =
    sentiment === "positive" ? "success" : sentiment === "negative" ? "danger" : sentiment === "mixed" ? "warning" : "default";
  return <Chip variant={variant} size="sm">{sentiment}</Chip>;
}

export function sheetHeader(
  sheet: SheetState,
  result: ScanResult,
  t: Translate,
  lang: "es" | "en" = "es",
): { title: string; eyebrow?: string } {
  const name = resultTitle(result);
  switch (sheet.kind) {
    case "nutrient":
      return { title: t(nutrientLabelKey(sheet.key)), eyebrow: t("nut.title") };
    case "ingredient": {
      const ing = result.ingredients_audit[sheet.index];
      return {
        title: ing?.raw_name || t("ing.title"),
        eyebrow: t("ing.sheet.order", { n: sheet.index + 1 }),
      };
    }
    case "radar": {
      const def = RADAR_SECTIONS.find((s) => s.key === sheet.section);
      const item = result.global_intelligence[sheet.section][sheet.index];
      return {
        title: item?.title || t("radar.title"),
        eyebrow: def ? t(def.titleKey) : t("radar.title"),
      };
    }
    case "identity":
      return { title: name, eyebrow: t("rad.identity") };
    case "breakdown":
      return { title: name, eyebrow: t("hero.score") };
    case "quality":
      return { title: name, eyebrow: t("rad.quality") };
    case "warn": {
      const wItem = result.label_radiography.warnings_and_storage[sheet.index];
      if (wItem) {
        const decoded = decodeLabel(result, lang).find((d) => d.sheetRef?.kind === "warn" && d.sheetRef.index === sheet.index);
        return {
          title: decoded?.title ?? t("rad.title"),
          eyebrow: decoded?.categoryLabel ?? t("nut.flagsTitle"),
        };
      }
      return { title: name, eyebrow: t("nut.flagsTitle") };
    }
    case "date": {
      const decoded = decodeLabel(result, lang).find((d) => d.sheetRef?.kind === "date" && d.sheetRef.index === sheet.index);
      return { title: decoded?.title ?? name, eyebrow: decoded?.categoryLabel ?? t("rad.title") };
    }
    case "code": {
      const decoded = decodeLabel(result, lang).find((d) => d.sheetRef?.kind === "code" && d.sheetRef.index === sheet.index);
      return { title: decoded?.title ?? name, eyebrow: decoded?.categoryLabel ?? t("rad.title") };
    }
    case "symbol": {
      const decoded = decodeLabel(result, lang).find((d) => d.sheetRef?.kind === "symbol" && d.sheetRef.index === sheet.index);
      return { title: decoded?.title ?? name, eyebrow: decoded?.categoryLabel ?? t("rad.title") };
    }
    case "callout": {
      const decoded = decodeLabel(result, lang).find((d) => d.sheetRef?.kind === "callout" && d.sheetRef.index === sheet.index);
      return { title: decoded?.title ?? name, eyebrow: decoded?.categoryLabel ?? t("rad.title") };
    }
    case "mfr":
      return {
        title: result.label_radiography.manufacturer_info.name ?? name,
        eyebrow: lang === "es" ? "Fabricante" : "Manufacturer",
      };
    case "profile":
      return { title: t("profile.title"), eyebrow: t("profile.subtitle") };
    default:
      return { title: name };
  }
}

export function SheetContents({ sheet, result, meta }: SheetContentsProps) {
  const { t, lang } = usePrefs();

  switch (sheet.kind) {
    case "nutrient": {
      const na = result.nutrition_analysis;
      const unit = nutrientUnit(sheet.key);
      const per100 = na.per_100_units[sheet.key];
      const perServing = na.per_serving[sheet.key];
      const perContainer = na.per_container[sheet.key];
      const basisUnit = na.basis_unit === "ml" ? "mL" : "g";
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card style={{ padding: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
              <h2 style={{ fontSize: 19, fontWeight: 700, color: "#f8fffb", margin: 0 }}>
                {t(nutrientLabelKey(sheet.key))}
              </h2>
              <Chip variant="info" size="sm">{unit}</Chip>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10 }}>
              {[
                { label: t("nut.col.serving"), value: perServing, highlight: false },
                { label: t("nut.col.per100", { unit: basisUnit }), value: per100, highlight: true },
                { label: t("nut.col.container"), value: perContainer, highlight: false },
              ].map((col) => (
                <div
                  key={col.label}
                  style={{
                    padding: "12px 10px",
                    borderRadius: 14,
                    textAlign: "center",
                    background: col.highlight ? "rgba(94,255,148,0.1)" : "rgba(255,255,255,0.04)",
                    border: `1px solid ${col.highlight ? "rgba(94,255,148,0.3)" : "rgba(248,255,251,0.08)"}`,
                  }}
                >
                  <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: col.highlight ? "#5eff94" : "#8ab9a8" }}>
                    {col.label}
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: col.highlight ? "#5eff94" : "#f8fffb", marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                    {col.value !== null && col.value !== undefined ? col.value.toFixed(1) : "—"}
                  </div>
                </div>
              ))}
            </div>
          </Card>
          {na.serving_size && (
            <Card style={{ padding: 16 }}>
              <Row label={t("nut.serving")} value={na.serving_size} />
              {na.servings_per_container !== null && (
                <Row label={t("nut.servingsPerContainer")} value={String(na.servings_per_container)} />
              )}
              <div style={{ paddingTop: 10 }}>
                <Row label={t("nut.basis")} value={t(`nut.basis.${na.basis_unit}` as DictKey)} />
              </div>
            </Card>
          )}
          <Explain title={t("nut.tapHint")} text={t("nut.noData", { unit: basisUnit })} />
        </div>
      );
    }

    case "ingredient": {
      const ing = result.ingredients_audit[sheet.index];
      if (!ing) return <div style={{ color: "#c4e4d8" }}>{t("ing.empty")}</div>;
      const chipVariant =
        ing.rating === "beneficial" ? "success" : ing.rating === "caution" ? "warning" : ing.rating === "harmful" ? "danger" : "default";
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card style={{ padding: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              <Chip variant={chipVariant} size="md">{ing.rating}</Chip>
              <Chip variant="default" size="sm">#{sheet.index + 1}</Chip>
            </div>
            <div style={{ fontSize: 17, fontWeight: 650, color: "#f8fffb", marginBottom: 6 }}>{ing.raw_name}</div>
            <div style={{ fontSize: 13, color: "#c4e4d8" }}>
              {ing.normalized_name || t("ing.unclassified")}
            </div>
          </Card>

          <Card style={{ padding: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#5eff94", marginBottom: 8 }}>
              {t("ing.sheet.nutritional")}
            </div>
            <p style={{ fontSize: 13, lineHeight: 1.7, color: "#c4e4d8", margin: 0 }}>{ing.nutritional_value_note}</p>
          </Card>

          <Card style={{ padding: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#ffbf3d", marginBottom: 8 }}>
              {t("ing.sheet.health")}
            </div>
            <p style={{ fontSize: 13, lineHeight: 1.7, color: "#c4e4d8", margin: 0 }}>{ing.health_impact_note}</p>
          </Card>

          <Card style={{ padding: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#8ab9a8", marginBottom: 8 }}>
              {t("ing.sheet.regulatory")}
            </div>
            {ing.regulatory_flags.length > 0 ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {ing.regulatory_flags.map((f, i) => (
                  <Chip key={i} variant="warning" size="sm">{f}</Chip>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: 13, color: "#8ab9a8", margin: 0 }}>{t("ing.sheet.regFlagsEmpty")}</p>
            )}
          </Card>

          {ing.deep_dive_detail && (
            <Card style={{ padding: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#3dd6ff", marginBottom: 8 }}>
                {t("ing.sheet.deepDive")}
              </div>
              <p style={{ fontSize: 13, lineHeight: 1.7, color: "#c4e4d8", margin: 0 }}>{ing.deep_dive_detail}</p>
            </Card>
          )}

          <Explain
            title="Cómo usar esta información"
            text="Es una guía educativa basada en lo que se leyó de la etiqueta. No sustituye el consejo de un profesional de salud ni los avisos oficiales del producto."
          />
        </div>
      );
    }

    case "radar": {
      const item = result.global_intelligence[sheet.section][sheet.index];
      if (!item) return <div style={{ color: "#c4e4d8" }}>{t("radar.title")}</div>;
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card style={{ padding: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              <SentimentChip sentiment={item.sentiment} />
              <Chip variant="default" size="sm">{formatDate(item.date, lang)}</Chip>
              {item.source_name && <Chip variant="info" size="sm">{item.source_name}</Chip>}
            </div>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: "#f8fffb", margin: "0px 0px 8px" }}>{item.title}</h2>
            <p style={{ fontSize: 14, lineHeight: 1.7, color: "#c4e4d8", margin: "0px 0px 10px" }}>{item.summary}</p>
            {item.deep_dive_detail && (
              <p style={{ fontSize: 13, lineHeight: 1.7, color: "#8ab9a8", margin: 0 }}>{item.deep_dive_detail}</p>
            )}
            {item.source_url && (
              <a
                href={item.source_url}
                target="_blank"
                rel="noreferrer noopener"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  marginTop: 14,
                  fontSize: 13,
                  fontWeight: 650,
                  color: "#5eff94",
                  textDecoration: "none",
                }}
              >
                {t("radar.openSource")}
                <ExternalLink size={14} strokeWidth={2} />
              </a>
            )}
          </Card>
          <Explain title={t("radar.disclaimer")} text={t("radar.scoringNote")} />
        </div>
      );
    }

    case "identity": {
      const id = result.product_identity;
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card style={{ padding: 18 }}>
            <Row label={t("rad.name")} value={id.name} />
            <Row label="Marca" value={id.brand} />
            <Row label="Variante" value={id.variant} />
            <Row label="Categoría" value={id.category} />
            <Row label="Contenido neto" value={id.net_content} />
            <Row label="Código de barras" value={id.barcode} />
            <div style={{ paddingTop: 12 }}>
              <Chip variant="info" size="sm">{id.verified_via}</Chip>
            </div>
          </Card>
          <Explain title={t("info.identity")} text={t("hero.identityLabelOnly")} />
        </div>
      );
    }

    case "breakdown": {
      const verdict = result.deterministic_verdict;
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card style={{ padding: 18 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#8ab9a8", marginBottom: 12 }}>
              {t("hero.score")}
            </div>
            {verdict.score_breakdown.length === 0 ? (
              <p style={{ fontSize: 13, color: "#8ab9a8", margin: 0 }}>{t("nut.noFlags")}</p>
            ) : (
              verdict.score_breakdown.map((item, i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 12,
                    padding: "10px 0px",
                    borderBottom: i === verdict.score_breakdown.length - 1 ? "none" : "1px solid rgba(248,255,251,0.08)",
                  }}
                >
                  <span
                    style={{
                      fontSize: 14,
                      fontWeight: 800,
                      color: item.points >= 0 ? "#5eff94" : "#ff5e6b",
                      fontVariantNumeric: "tabular-nums",
                      minWidth: 44,
                    }}
                  >
                    {item.points > 0 ? `+${item.points}` : item.points}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#f8fffb" }}>{item.label}</div>
                    <div style={{ fontSize: 12, color: "#8ab9a8", marginTop: 2 }}>{item.evidence}</div>
                  </div>
                </div>
              ))
            )}
          </Card>
          {verdict.is_provisional && (
            <Card style={{ padding: 16, background: "rgba(255,191,61,0.1)", border: "1px solid rgba(255,191,61,0.3)" }}>
              <p style={{ fontSize: 13, color: "#ffbf3d", margin: 0 }}>
                {Math.round(verdict.data_completeness * 100)}%
              </p>
            </Card>
          )}
        </div>
      );
    }

    case "quality": {
      const q = result.scan_quality;
      const hint = t(`rad.quality.hint.${q.confidence}` as DictKey);
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card style={{ padding: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
              <Chip
                variant={q.confidence === "high" ? "success" : q.confidence === "medium" ? "warning" : "danger"}
                size="md"
              >
                {t(`rad.quality.${q.confidence}` as DictKey)}
              </Chip>
            </div>
            <p style={{ fontSize: 13, lineHeight: 1.7, color: "#c4e4d8", margin: 0 }}>{hint}</p>
            {q.additional_photo_reason && (
              <p style={{ fontSize: 13, color: "#ffbf3d", marginTop: 10, marginBottom: 0 }}>{q.additional_photo_reason}</p>
            )}
          </Card>
          <Explain title={t("rad.quality")} text={hint} />
        </div>
      );
    }

    case "warn": {
      const labelWarn = result.label_radiography.warnings_and_storage[sheet.index];
      if (labelWarn) {
        const decoded = decodeLabel(result, lang).find((d) => d.sheetRef?.kind === "warn" && d.sheetRef.index === sheet.index);
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Card style={{ padding: 18 }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                {decoded && <Chip variant={decoded.trust === "official" ? "danger" : "warning"} size="sm">{decoded.trustLabel}</Chip>}
                <Chip variant={labelWarn.confidence === "high" ? "success" : labelWarn.confidence === "medium" ? "warning" : "danger"} size="sm">
                  {t(`rad.quality.${labelWarn.confidence}` as DictKey)}
                </Chip>
              </div>
              <div style={{ fontSize: 17, fontWeight: 720, color: "#f8fffb", marginBottom: 6 }}>
                {decoded?.title ?? labelWarn.kind}
              </div>
              <Row label={lang === "es" ? "Texto impreso" : "Printed"} value={labelWarn.raw_text} />
              {decoded?.issuer && <Row label={lang === "es" ? "Tipo" : "Type"} value={decoded.issuer} />}
            </Card>
            {decoded && (
              <>
                <Card style={{ padding: 16 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#ff5e6b", marginBottom: 6 }}>
                    {lang === "es" ? "¿Qué significa?" : "What does it mean?"}
                  </div>
                  <p style={{ fontSize: 13.5, lineHeight: 1.65, color: "#c4e4d8", margin: 0 }}>{decoded.meaning}</p>
                </Card>
                <Explain title={lang === "es" ? "Consejo para consumidor" : "Consumer tip"} text={decoded.consumerTip} />
              </>
            )}
          </div>
        );
      }
      const flags = result.nutrition_analysis.red_flags;
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {flags.length === 0 ? (
            <Card style={{ padding: 18 }}>
              <p style={{ fontSize: 13, color: "#8ab9a8", margin: 0 }}>{t("nut.noFlags")}</p>
            </Card>
          ) : (
            flags.map((flag, i) => (
              <Card
                key={i}
                style={{
                  padding: 16,
                  background: flag.severity === "red" ? "rgba(255,94,107,0.1)" : "rgba(255,191,61,0.1)",
                  border: `1px solid ${flag.severity === "red" ? "rgba(255,94,107,0.3)" : "rgba(255,191,61,0.3)"}`,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <Chip variant={flag.severity === "red" ? "danger" : "warning"} size="sm">{flag.severity}</Chip>
                </div>
                <div style={{ fontSize: 14, fontWeight: 650, color: "#f8fffb", marginBottom: 4 }}>{flag.label}</div>
                <p style={{ fontSize: 13, lineHeight: 1.6, color: "#c4e4d8", margin: 0 }}>{flag.detail}</p>
              </Card>
            ))
          )}
        </div>
      );
    }

    case "date": {
      const item = result.label_radiography.dates_and_lots[sheet.index];
      const decoded = decodeLabel(result, lang).find((d) => d.sheetRef?.kind === "date" && d.sheetRef.index === sheet.index);
      if (!item) return <div style={{ color: "#c4e4d8" }}>{t("rad.title")}</div>;
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Card style={{ padding: 18 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              {decoded && <Chip variant="info" size="sm">{decoded.categoryLabel}</Chip>}
              <Chip variant={item.confidence === "high" ? "success" : item.confidence === "medium" ? "warning" : "danger"} size="sm">
                {t(`rad.quality.${item.confidence}` as DictKey)}
              </Chip>
            </div>
            <div style={{ fontSize: 17, fontWeight: 720, color: "#f8fffb", marginBottom: 6 }}>
              {decoded?.title ?? item.kind}
            </div>
            <Row label={lang === "es" ? "Impreso" : "Printed"} value={item.raw_text} />
            <Row label={lang === "es" ? "Interpretado" : "Parsed"} value={item.parsed_value} />
            {decoded?.issuer && <Row label={lang === "es" ? "Referencia" : "Reference"} value={decoded.issuer} />}
          </Card>
          {decoded && (
            <>
              <Card style={{ padding: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#5eff94", marginBottom: 6 }}>
                  {lang === "es" ? "¿Qué significa?" : "What does it mean?"}
                </div>
                <p style={{ fontSize: 13.5, lineHeight: 1.65, color: "#c4e4d8", margin: 0 }}>{decoded.meaning}</p>
              </Card>
              <Explain title={lang === "es" ? "Consejo para consumidor" : "Consumer tip"} text={decoded.consumerTip} />
            </>
          )}
        </div>
      );
    }

    case "code": {
      const item = result.label_radiography.regulatory_and_deposit_codes[sheet.index];
      const decoded = decodeLabel(result, lang).find((d) => d.sheetRef?.kind === "code" && d.sheetRef.index === sheet.index);
      if (!item) return <div style={{ color: "#c4e4d8" }}>{t("rad.title")}</div>;
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Card style={{ padding: 18 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              {decoded && <Chip variant="info" size="sm">{decoded.trustLabel}</Chip>}
              <Chip variant={item.confidence === "high" ? "success" : item.confidence === "medium" ? "warning" : "danger"} size="sm">
                {t(`rad.quality.${item.confidence}` as DictKey)}
              </Chip>
            </div>
            <div style={{ fontSize: 17, fontWeight: 720, color: "#f8fffb", marginBottom: 6 }}>
              {decoded?.title ?? item.code_type}
            </div>
            <Row label={lang === "es" ? "Texto impreso" : "Printed"} value={item.raw_text} />
            <Row label={lang === "es" ? "Jurisdicción" : "Jurisdiction"} value={item.jurisdiction ?? decoded?.issuer ?? null} />
          </Card>
          {decoded && (
            <>
              <Card style={{ padding: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#5eff94", marginBottom: 6 }}>
                  {lang === "es" ? "¿Qué significa?" : "What does it mean?"}
                </div>
                <p style={{ fontSize: 13.5, lineHeight: 1.65, color: "#c4e4d8", margin: 0 }}>{decoded.meaning}</p>
              </Card>
              <Explain title={lang === "es" ? "Consejo para consumidor" : "Consumer tip"} text={decoded.consumerTip} />
            </>
          )}
        </div>
      );
    }

    case "symbol": {
      const item = result.label_radiography.symbols_and_certifications[sheet.index];
      const decoded = decodeLabel(result, lang).find((d) => d.sheetRef?.kind === "symbol" && d.sheetRef.index === sheet.index);
      if (!item) return <div style={{ color: "#c4e4d8" }}>{t("rad.title")}</div>;
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Card style={{ padding: 18 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              {decoded && <Chip variant="success" size="sm">{decoded.trustLabel}</Chip>}
              <Chip variant={item.confidence === "high" ? "success" : item.confidence === "medium" ? "warning" : "danger"} size="sm">
                {t(`rad.quality.${item.confidence}` as DictKey)}
              </Chip>
            </div>
            <div style={{ fontSize: 17, fontWeight: 720, color: "#f8fffb", marginBottom: 6 }}>
              {decoded?.title ?? item.name_raw}
            </div>
            <Row label={lang === "es" ? "Detectado" : "Detected"} value={item.name_raw} />
            <Row label={lang === "es" ? "Texto legible" : "Text"} value={item.raw_text} />
            {decoded?.issuer && <Row label={lang === "es" ? "Certificador / Autoridad" : "Issuer"} value={decoded.issuer} />}
            <Row label={lang === "es" ? "Base" : "Basis"} value={item.basis === "readable_text" ? (lang === "es" ? "Texto legible" : "Readable text") : item.basis === "recognized_symbol" ? (lang === "es" ? "Símbolo visual" : "Visual symbol") : (lang === "es" ? "Ambiguo" : "Ambiguous")} />
          </Card>
          {decoded && (
            <>
              <Card style={{ padding: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#5eff94", marginBottom: 6 }}>
                  {lang === "es" ? "¿Qué certifica?" : "What does it certify?"}
                </div>
                <p style={{ fontSize: 13.5, lineHeight: 1.65, color: "#c4e4d8", margin: 0 }}>{decoded.meaning}</p>
              </Card>
              <Explain title={lang === "es" ? "Consejo para consumidor" : "Consumer tip"} text={decoded.consumerTip} />
            </>
          )}
        </div>
      );
    }

    case "callout": {
      const item = (result.label_radiography.editorial_and_promos ?? [])[sheet.index];
      const decoded = decodeLabel(result, lang).find((d) => d.sheetRef?.kind === "callout" && d.sheetRef.index === sheet.index);
      if (!item) return <div style={{ color: "#c4e4d8" }}>{t("rad.title")}</div>;
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Card style={{ padding: 18 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              {decoded && <Chip variant="warning" size="sm">{decoded.categoryLabel}</Chip>}
              {decoded && <Chip variant="info" size="sm">{decoded.trustLabel}</Chip>}
            </div>
            <div style={{ fontSize: 17, fontWeight: 720, color: "#f8fffb", marginBottom: 6 }}>
              {decoded?.title ?? item.raw_text}
            </div>
            <Row label={lang === "es" ? "Texto en envase" : "On-pack text"} value={item.raw_text} />
            {decoded?.issuer && <Row label={lang === "es" ? "Referencia" : "Reference"} value={decoded.issuer} />}
          </Card>
          {decoded && (
            <>
              <Card style={{ padding: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#ffbf3d", marginBottom: 6 }}>
                  {lang === "es" ? "¿Qué es y por qué aparece?" : "What is it & why is it here?"}
                </div>
                <p style={{ fontSize: 13.5, lineHeight: 1.65, color: "#c4e4d8", margin: 0 }}>{decoded.meaning}</p>
              </Card>
              <Explain title={lang === "es" ? "Consejo para consumidor" : "Consumer tip"} text={decoded.consumerTip} />
            </>
          )}
        </div>
      );
    }

    case "mfr": {
      const m = result.label_radiography.manufacturer_info;
      const id = result.product_identity;
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Card style={{ padding: 18 }}>
            <Row label={lang === "es" ? "Empresa" : "Company"} value={m.name ?? id.brand} />
            <Row label={lang === "es" ? "Dirección" : "Address"} value={m.address} />
            <Row label={lang === "es" ? "País" : "Country"} value={m.country} />
            <Row label={lang === "es" ? "Teléfono" : "Phone"} value={m.phone} />
            <Row label={lang === "es" ? "Sitio web" : "Website"} value={m.website} />
            {m.raw_text && <Row label={lang === "es" ? "Texto impreso" : "Printed"} value={m.raw_text} />}
          </Card>
          <Explain
            title={lang === "es" ? "'Hecho en' vs 'Distribuido por'" : "'Made in' vs 'Distributed by'"}
            text={
              lang === "es"
                ? "'Hecho en' indica el país donde se fabricó el alimento; 'Distribuido por' o 'Importado por' solo indica la oficina comercial o distribuidora."
                : "'Made in' indicates where the food was produced; 'Distributed by' or 'Imported by' only identifies the commercial distributor."
            }
          />
        </div>
      );
    }

    case "profile":
      return <ProfilePanel />;

    default:
      return (
        <Card style={{ padding: 18 }}>
          <p style={{ fontSize: 13, color: "#c4e4d8", margin: 0 }}>{resultTitle(result)}</p>
          {meta ? null : null}
        </Card>
      );
  }
}

export default SheetContents;
