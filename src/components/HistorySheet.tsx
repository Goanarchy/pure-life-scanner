"use client";

import { useEffect, useState } from "react";
import { ScanLine, Trash2 } from "lucide-react";
import { usePrefs } from "@/components/providers";
import { Sheet } from "@/components/Sheet";
import { Button, Card, ToneChip, EmptyNote } from "./UI";
import type { HistoryRecord } from "@/lib/client/history";
import { fmtTimestamp, gradeTone, resultTitle } from "@/lib/client/nutritionView";
import type { DictKey } from "@/lib/i18n/dictionary";

export function HistorySheet({
  open,
  onClose,
  records,
  onOpenRecord,
  onDelete,
  onClear,
}: {
  open: boolean;
  onClose: () => void;
  records: HistoryRecord[];
  onOpenRecord: (rec: HistoryRecord) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
}) {
  const { t, lang } = usePrefs();
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!open) setConfirmClear(false);
  }, [open]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("history.title")}
      eyebrow={
        records.length > 0
          ? `${t("history.local")} · ${t("history.count", { n: records.length })}`
          : t("history.local")
      }
    >
      {records.length === 0 ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", padding: "28px 4px" }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "1px solid rgba(248,255,251,0.12)",
              background: "rgba(255,255,255,0.05)",
              color: "#8ab9a8",
            }}
          >
            <ScanLine size={24} strokeWidth={1.7} />
          </div>
          <p style={{ marginTop: 18, fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em", color: "#f8fffb", margin: "18px 0 0" }}>
            {t("history.empty")}
          </p>
          <p style={{ marginTop: 8, maxWidth: "32ch", fontSize: 13.5, lineHeight: 1.7, color: "#9fd8c2", margin: "8px 0 0" }}>
            {t("history.emptyHint")}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {records.map((rec) => {
            const res = rec.result[lang];
            const v = res.deterministic_verdict;
            const tone = gradeTone(v.grade_label);
            const gradeKey = `grade.${v.grade_label}` as DictKey;
            return (
              <Card key={rec.id} style={{ padding: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => onOpenRecord(rec)}
                    aria-label={`${t("history.open")}: ${resultTitle(res)}`}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      textAlign: "left",
                      background: "transparent",
                      border: "none",
                      cursor: "pointer",
                      color: "inherit",
                      font: "inherit",
                      padding: 0,
                    }}
                  >
                    {rec.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={rec.thumb}
                        alt=""
                        style={{ width: 56, height: 56, flexShrink: 0, borderRadius: 12, border: "1px solid rgba(248,255,251,0.12)", objectFit: "cover" }}
                      />
                    ) : (
                      <span
                        style={{
                          width: 56,
                          height: 56,
                          flexShrink: 0,
                          borderRadius: 12,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          border: "1px solid rgba(248,255,251,0.12)",
                          background: "rgba(255,255,255,0.05)",
                          color: "#8ab9a8",
                        }}
                      >
                        <ScanLine size={20} strokeWidth={1.7} />
                      </span>
                    )}
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span
                          style={{
                            minWidth: 38,
                            flexShrink: 0,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            borderRadius: 8,
                            padding: "4px 8px",
                            fontSize: 13,
                            fontWeight: 700,
                            color: "#5eff94",
                            background: "rgba(94,255,148,0.12)",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {v.score_0_to_100 ?? "—"}
                        </span>
                        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 14, fontWeight: 600, color: "#f8fffb" }}>
                          {resultTitle(res)}
                        </span>
                      </span>
                      <span style={{ marginTop: 6, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: 11, color: "#8ab9a8" }}>
                        <span style={{ color: "#9fd8c2" }}>{t(gradeKey)}</span>
                        <span aria-hidden="true">·</span>
                        <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmtTimestamp(rec.savedAt, lang)}</span>
                        {rec.meta.demo ? <ToneChip tone="indigo">{t("demo.badge")}</ToneChip> : null}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(rec.id)}
                    aria-label={t("common.delete")}
                    style={{
                      width: 36,
                      height: 36,
                      flexShrink: 0,
                      borderRadius: 12,
                      border: "1px solid rgba(248,255,251,0.12)",
                      background: "transparent",
                      color: "#8ab9a8",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Trash2 size={15} strokeWidth={1.8} />
                  </button>
                </div>
              </Card>
            );
          })}

          <div style={{ paddingTop: 6 }}>
            {confirmClear ? (
              <Card style={{ padding: 14 }}>
                <p style={{ fontSize: 13, fontWeight: 600, color: "#f8fffb", margin: "0 0 10px" }}>{t("history.clearConfirm")}</p>
                <div style={{ display: "flex", gap: 8 }}>
                  <Button variant="secondary" size="sm" onClick={() => setConfirmClear(false)}>
                    {t("common.cancel")}
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      onClear();
                      setConfirmClear(false);
                    }}
                  >
                    {t("common.delete")}
                  </Button>
                </div>
              </Card>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setConfirmClear(true)} leftIcon={<Trash2 size={14} strokeWidth={1.8} />}>
                {t("history.clear")}
              </Button>
            )}
          </div>

          <EmptyNote>{t("history.emptyHint")}</EmptyNote>
        </div>
      )}
    </Sheet>
  );
}

export default HistorySheet;
