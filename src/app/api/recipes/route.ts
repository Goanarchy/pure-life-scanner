import { z } from "zod";
import { findGlobalRecipes } from "@/lib/recipes/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

const RecipeRequestSchema = z
  .object({
    cartTitles: z.array(z.string().max(180)).max(40).default([]),
    excludeIds: z.array(z.string().max(64)).max(80).default([]),
    filter: z.enum(["all", "fast", "easy", "vegetarian", "match"]).default("all"),
    limit: z.number().int().min(1).max(10).default(6),
    deep: z.boolean().default(false),
    lang: z.enum(["es", "en"]).default("es"),
  })
  .strict();

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "INVALID_JSON" }, { status: 400 });
  }
  const parsed = RecipeRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: "INVALID_REQUEST" }, { status: 400 });
  }

  const data = await findGlobalRecipes(parsed.data);
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
