import type { HealthResponse } from "@/lib/contracts/stream";
import { LEXICON_VERSION } from "@/lib/engine/lexicon";
import { RULES_VERSION } from "@/lib/engine/scoring";
import { getEnv } from "@/lib/server/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const env = getEnv();
  const provider = env.visionProvider ?? "none";
  const aiConfigured = Boolean(env.visionProvider) && !env.forceDemo;
  const payload: HealthResponse & { forceDemo: boolean } = {
    ok: true,
    aiConfigured,
    provider: aiConfigured ? provider : "none",
    visionModel: aiConfigured
      ? provider === "openai"
        ? env.visionModel
        : env.geminiVisionModel
      : null,
    radarModel: aiConfigured
      ? provider === "openai"
        ? env.radarModel
        : env.geminiRadarModel
      : null,
    radarWebConfigured: aiConfigured,
    openFdaKeyConfigured: Boolean(env.openfdaKey),
    forceDemo: env.forceDemo,
    demoAvailable: true,
    lexiconVersion: LEXICON_VERSION,
    rulesVersion: RULES_VERSION,
    serverTime: new Date().toISOString(),
  };
  return Response.json(payload, {
    headers: { "Cache-Control": "no-store" },
  });
}
