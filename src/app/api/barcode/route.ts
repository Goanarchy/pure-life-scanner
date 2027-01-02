import { z } from "zod";
import { ProfileRuleFlagsSchema, ScanResultSchema, emptyNutrientPanel } from "@/lib/contracts/schemas";
import type { ResultEnvelope } from "@/lib/contracts/stream";
import { buildCuratedRestrictions, buildScan, makeEmptyRadiography, resolveIngredients } from "@/lib/engine/buildResults";
import type { RadarRunMeta } from "@/lib/engine/radarTypes";
import { getEnv } from "@/lib/server/env";
import { fetchOffProduct } from "@/lib/server/openfoodfacts";
import { fetchUpcItemDb } from "@/lib/server/upcitemdb";
import { fetchUsdaFood } from "@/lib/server/usda";
import { fetchOpenFdaRecalls } from "@/lib/server/openfda";
import { resolveBrandLogo } from "@/lib/server/brandAssets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const BarcodeRequestSchema = z
  .object({
    barcode: z.string().regex(/^\d{8,14}$/),
    profileFlags: ProfileRuleFlagsSchema.optional(),
  })
  .strict();

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "INVALID_JSON" }, { status: 400 });
  }
  const parsed = BarcodeRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "INVALID_BARCODE", detail: "Ingresa entre 8 y 14 dígitos numéricos." }, { status: 400 });
  }

  const t0 = Date.now();
  const { barcode, profileFlags } = parsed.data;
  const env = getEnv();
  const offCfg = {
    baseUrl: env.offBaseUrl,
    stagingAuth: env.offStagingAuth,
    cacheTtlMs: env.offCacheTtlMs,
  };

  const [off, upc, usda] = await Promise.all([
    fetchOffProduct(barcode, 4500, env.offUserAgent, offCfg).catch(() => null),
    fetchUpcItemDb(barcode, 4500).catch(() => null),
    fetchUsdaFood({ barcode }, env.usdaKey, 4500).catch(() => null),
  ]);

  if (!off?.found && !upc?.found && !usda?.found) {
    return Response.json(
      { error: "NOT_FOUND", detail: "No encontramos este código de barras en Open Food Facts, UPCitemdb ni USDA. Toma una foto de la etiqueta." },
      { status: 404 },
    );
  }

  const brand = off?.brand ?? usda?.brand ?? upc?.brand ?? null;
  const name = off?.name ?? usda?.name ?? upc?.name ?? null;
  const category = off?.category ?? usda?.category ?? upc?.category ?? null;
  const netContent = off?.netContent ?? null;
  const imageUrl = off?.imageUrl ?? upc?.imageUrl ?? null;
  const imageSource: "off" | "upcitemdb" | "none" = off?.imageUrl ? "off" : upc?.imageUrl ? "upcitemdb" : "none";

  const [logo, fda] = await Promise.all([
    resolveBrandLogo({ brand }, 2800).catch(() => ({ url: null, source: "none" as const })),
    fetchOpenFdaRecalls(
      { brand, name, barcodes: [barcode], lots: [], plantCodes: [], packDates: [], bestByDates: [] },
      env.timeouts.lookup,
      env.openfdaKey,
    ).catch(() => ({ ok: false, items: [] })),
  ]);

  const ingredientsRaw =
    off?.ingredientsRaw && off.ingredientsRaw.length > 0
      ? off.ingredientsRaw
      : usda?.ingredientsRaw ?? [];
  const nutritionPer100 = off?.per100 ?? usda?.per100 ?? null;
  const nutritionBasis: "g" | "ml" | "unknown" = off?.per100
    ? off.basisUnit ?? "g"
    : usda?.per100
      ? usda.basisUnit
      : "unknown";
  const nutritionServing = off?.per100 ? off.servingSize ?? null : usda?.servingSize ?? null;
  const resolved = resolveIngredients(ingredientsRaw);
  const curated = buildCuratedRestrictions(resolved);

  const radarMeta: RadarRunMeta = {
    lastCheckedAt: new Date().toISOString(),
    factor: fda.ok ? 0.5 : 0,
    webConfigured: false,
    webOk: false,
    openFdaOk: fda.ok,
    demo: false,
    notes: [
      {
        es: "Consulta rápida por código de barras (OFF + UPCitemdb + USDA + openFDA).",
        en: "Fast barcode lookup (OFF + UPCitemdb + USDA + openFDA).",
      },
    ],
  };

  const built = buildScan({
    quality: {
      confidence: nutritionPer100 && ingredientsRaw.length > 0 ? "high" : nutritionPer100 ? "medium" : "low",
      needs_additional_photo: !nutritionPer100 || ingredientsRaw.length === 0,
      additional_photo_reason: !nutritionPer100
        ? "Encontramos el producto, pero falta la tabla nutricional completa. Toma una foto de la etiqueta."
        : ingredientsRaw.length === 0
          ? "Encontramos la tabla nutricional, pero falta la lista de ingredientes."
          : null,
      requested_angle: !nutritionPer100 ? "nutrition_facts" : ingredientsRaw.length === 0 ? "ingredients_list" : null,
    },
    identity: {
      brand,
      name,
      variant: null,
      category,
      barcode,
      net_content: netContent,
      image_url: imageUrl,
      brand_logo_url: logo.url,
      image_source: imageSource,
      brand_logo_source: logo.source,
      verified_via: off?.found && usda?.found ? "barcode_off+usda+label" : usda?.found ? "barcode_usda" : "barcode_off",
    },
    radiography: makeEmptyRadiography(),
    nutritionExtraction: nutritionPer100
      ? {
          serving_size_raw: nutritionServing,
          servings_per_container_raw: null,
          basis_unit: nutritionBasis,
          panel_basis: "per_100",
          panel_values: nutritionPer100,
          other_nutrients: [],
          panel_complete: true,
          confidence: off?.per100 ? "high" : "medium",
        }
      : {
          serving_size_raw: null,
          servings_per_container_raw: null,
          basis_unit: "unknown",
          panel_basis: "unknown",
          panel_values: emptyNutrientPanel(),
          other_nutrients: [],
          panel_complete: false,
          confidence: "low",
        },
    ingredientsRaw,
    ingredientsListComplete: ingredientsRaw.length > 0,
    radarItems: [...curated, ...fda.items],
    radarMeta,
    profileFlags,
  });

  const envelope: ResultEnvelope = {
    result: {
      es: ScanResultSchema.parse(built.es),
      en: ScanResultSchema.parse(built.en),
    },
    meta: {
      demo: false,
      provider: "demo",
      elapsedMs: Date.now() - t0,
      images: 0,
      radar: {
        webConfigured: false,
        webOk: false,
        openFdaOk: fda.ok,
        curated: curated.length,
        factor: fda.ok ? 0.5 : 0,
        notes: radarMeta.notes,
      },
      warnings: [
        {
          es: "Resultado obtenido por código de barras (OFF / UPCitemdb / USDA).",
          en: "Result fetched via barcode lookup (OFF / UPCitemdb / USDA).",
        },
      ],
      profile: {
        applied: built.evaluation.profileApplied,
        baseScore: built.es.deterministic_verdict.base_score_0_to_100 ?? built.es.deterministic_verdict.score_0_to_100,
        finalScore: built.es.deterministic_verdict.score_0_to_100,
      },
      dataSources: {
        off: Boolean(off?.found),
        upcitemdb: Boolean(upc?.found),
        usda: Boolean(usda?.found),
        brandLogo: logo.source,
        openfda: fda.ok && fda.items.length > 0,
        webRadar: false,
      },
    },
  };

  return Response.json(envelope, { headers: { "Cache-Control": "no-store" } });
}
