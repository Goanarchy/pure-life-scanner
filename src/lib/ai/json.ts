/** Extrae el primer objeto JSON válido de un texto de modelo (tolera cercas markdown y texto alrededor). */
export function extractJsonObject(text: string): unknown {
  const cleaned = text
    .replace(/^\uFEFF/, "")
    .replace(/```(?:json)?/gi, "")
    .replace(/```/g, "")
    .trim();

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("No JSON object found in model output");
  }
  const candidate = cleaned.slice(start, end + 1);
  return JSON.parse(candidate);
}

export function formatZodError(err: { issues: { path: (string | number)[]; message: string }[] }): string {
  return err.issues
    .slice(0, 12)
    .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("; ");
}

export function truncate(s: string, max = 500): string {
  return s.length > max ? `${s.slice(0, max)}…` : s;
}
