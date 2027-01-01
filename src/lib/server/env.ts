export type AiProvider = "openai" | "gemini";

function num(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function getEnv() {
  const openaiKey = process.env.OPENAI_API_KEY?.trim() ?? "";
  const geminiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const explicit = (process.env.AI_PROVIDER ?? "").trim().toLowerCase();

  const visionProvider: AiProvider | null =
    explicit === "openai" && openaiKey
      ? "openai"
      : explicit === "gemini" && geminiKey
        ? "gemini"
        : explicit === "openai" || explicit === "gemini"
          ? null
          : openaiKey
            ? "openai"
            : geminiKey
              ? "gemini"
              : null;

  // Open Food Facts config
  const offEnv = (process.env.OFF_ENV?.trim() || "production").toLowerCase();
  const isStaging = offEnv === "staging";
  const offBaseUrl = isStaging
    ? "https://world.openfoodfacts.net"
    : "https://world.openfoodfacts.org";
  const offStagingAuth = isStaging ? "Basic b2ZmOm9mZg==" : undefined; // off:off

  return {
    openaiKey,
    geminiKey,
    visionProvider,
    radarProvider: visionProvider,
    openaiBaseUrl: (process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/+$/, ""),
    visionModel: process.env.VISION_MODEL?.trim() || "gpt-4o-mini",
    radarModel: process.env.RADAR_MODEL?.trim() || "gpt-4o-mini",
    // Defaults gratuitos del Free Tier de Gemini (sin tarjeta). Los modelos 2.5 ya no
    // están disponibles para cuentas nuevas (404). Google Search grounding en 3.x
    // requiere plan de pago; por eso el Radar tiene un respaldo web sin clave.
    geminiVisionModel: process.env.GEMINI_VISION_MODEL?.trim() || "gemini-3.5-flash-lite",
    geminiRadarModel: process.env.GEMINI_RADAR_MODEL?.trim() || "gemini-3.5-flash-lite",
    openfdaKey: process.env.OPENFDA_API_KEY?.trim() ?? "",
    usdaKey: process.env.USDA_API_KEY?.trim() ?? "",
    offUserAgent:
      process.env.OFF_USER_AGENT?.trim() || "PureLifeScanner/1.0 (open-source PWA; contact: local-dev@example.invalid)",
    offBaseUrl,
    offStagingAuth,
    offCacheTtlMs: num(process.env.OFF_CACHE_TTL_MS, 3600000),
    forceDemo: process.env.FORCE_DEMO === "1",
    timeouts: {
      vision: num(process.env.VISION_TIMEOUT_MS, 25000),
      radar: num(process.env.RADAR_TIMEOUT_MS, 16000),
      lookup: num(process.env.LOOKUP_TIMEOUT_MS, 3500),
    },
  };
}

export type OffEnvConfig = {
  baseUrl: string;
  stagingAuth?: string;
  cacheTtlMs: number;
};

export function providerLabel(provider: AiProvider | null): string {
  if (provider === "openai") return "OpenAI-compatible";
  if (provider === "gemini") return "Google Gemini";
  return "none";
}
