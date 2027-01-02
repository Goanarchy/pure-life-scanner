import type { RequestedAngle, ScanResult, ProfileRuleFlags, ScanContextOverride } from "./schemas";

/** Contratos de streaming SSE compartidos entre servidor y cliente. */

export type StageId = "decode" | "audit" | "glossary" | "radar";
export type StageStatus = "active" | "done" | "partial" | "error";

export interface StageEvent {
  id: StageId;
  status: StageStatus;
  detail?: string;
}

export type BlockingKey = "nutrition" | "ingredients" | "identity" | "traceability";

export interface RequestPhotoEvent {
  angle: RequestedAngle;
  reason: string | null;
  blocking: BlockingKey[];
  // v2.0
  traceabilityReason?: "lot_code" | "plant_code" | "pack_date" | "best_by_date";
}

export interface PartialRadarEvent {
  source: "curated" | "openfda" | "web";
  count: number;
  titles: { es: string; en: string }[];
}

export interface BiText {
  es: string;
  en: string;
}

export interface ResultMeta {
  demo: boolean;
  provider: "demo" | "openai" | "gemini";
  elapsedMs: number;
  images: number;
  radar: {
    webConfigured: boolean;
    webOk: boolean;
    openFdaOk: boolean;
    curated: number;
    factor: 0 | 0.5 | 1;
    notes: BiText[];
  };
  warnings: BiText[];
  // v2.0
  traceability?: {
    lotCodeMatched: boolean;
    plantCodeMatched: boolean;
    requestedLotPhoto: boolean;
    fdaMatchLevel: "confirmed" | "possible" | "none";
  };
  profile?: {
    applied: boolean;
    baseScore: number | null;
    finalScore: number | null;
  };
  // v2.1: fuentes enriquecidas en paralelo
  dataSources?: {
    off: boolean;
    upcitemdb: boolean;
    usda: boolean;
    brandLogo: "wikimedia" | "domain_icon" | "none";
    openfda: boolean;
    webRadar: boolean;
  };
}

export interface ResultEnvelope {
  result: { es: ScanResult; en: ScanResult };
  meta: ResultMeta;
}

export interface ErrorEvent {
  code: string;
  detail?: string;
  retryable: boolean;
}

export type ImageMime = "image/jpeg" | "image/png" | "image/webp";

export interface ScanImagePayload {
  base64: string;
  mimeType: ImageMime;
}

export interface ScanRequest {
  mode: "live" | "demo";
  demoId?: string;
  barcodeHint?: string;
  images?: ScanImagePayload[];
  // v2.0
  voiceContext?: string;
  profileFlags?: ProfileRuleFlags;
  contextOverride?: ScanContextOverride;
}

export type SseEventName = "stage" | "request_photo" | "partial" | "result" | "error";

export interface HealthResponse {
  ok: true;
  aiConfigured: boolean;
  provider: "openai" | "gemini" | "none";
  visionModel: string | null;
  radarModel: string | null;
  radarWebConfigured: boolean;
  openFdaKeyConfigured: boolean;
  forceDemo: boolean;
  demoAvailable: true;
  lexiconVersion: string;
  rulesVersion: string;
  serverTime: string;
}
