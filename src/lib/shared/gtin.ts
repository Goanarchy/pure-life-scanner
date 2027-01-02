/**
 * Utilidades compartidas de validación y canonicalización de GTIN (cliente y servidor).
 * Evita que el mismo producto se trate como dos distintos por ceros a la izquierda
 * (UPC-A de 12 dígitos vs EAN-13 de 13 dígitos) o por lecturas parciales/erróneas.
 */

export const RETAIL_BARCODE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"] as const;

export function cleanGtinDigits(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  return /^\d{8,14}$/.test(digits) ? digits : null;
}

/** Expande un UPC-E de 8 dígitos ([NS][6 dígitos][CD]) a su equivalente UPC-A de 12 dígitos. */
export function expandUpcE(raw: string): string | null {
  const d = raw.replace(/\D/g, "");
  if (d.length !== 8) return null;
  const ns = d[0];
  if (ns !== "0" && ns !== "1") return null;
  const a = d[1], b = d[2], c = d[3], e = d[4], f = d[5], g = d[6], check = d[7];
  if (g === "0" || g === "1" || g === "2") return `${ns}${a}${b}${g}0000${c}${e}${f}${check}`;
  if (g === "3") return `${ns}${a}${b}${c}00000${e}${f}${check}`;
  if (g === "4") return `${ns}${a}${b}${c}${e}00000${f}${check}`;
  return `${ns}${a}${b}${c}${e}${f}0000${g}${check}`;
}

/**
 * Valida el dígito verificador GS1 Mod-10 para EAN-8, UPC-A (12), EAN-13 y GTIN-14.
 * Si `format === "upc_e"`, primero expande a UPC-A de 12 dígitos.
 */
export function isValidGs1CheckDigit(raw: string | null | undefined, format?: string | null): boolean {
  const digits = cleanGtinDigits(raw);
  if (!digits) return false;

  const normalized =
    format === "upc_e" && digits.length === 8
      ? expandUpcE(digits)
      : digits;
  if (!normalized) return false;

  const len = normalized.length;
  if (len !== 8 && len !== 12 && len !== 13 && len !== 14) return false;

  let sum = 0;
  // Ponderación GS1 desde la derecha (sin contar el dígito verificador): 3, 1, 3, 1...
  for (let i = len - 2, pos = 0; i >= 0; i--, pos++) {
    const n = normalized.charCodeAt(i) - 48;
    sum += pos % 2 === 0 ? n * 3 : n;
  }
  const expected = (10 - (sum % 10)) % 10;
  const actual = normalized.charCodeAt(len - 1) - 48;
  return expected === actual;
}

/**
 * Convierte un GTIN válido (8, 12, 13 o 14 dígitos) a su forma canónica GTIN-14.
 * Así "049000042566" (UPC-A) y "0049000042566" (EAN-13) producen la misma clave.
 */
export function canonicalGtin(raw: string | null | undefined, format?: string | null): string | null {
  const digits = cleanGtinDigits(raw);
  if (!digits) return null;
  const expanded =
    format === "upc_e" && digits.length === 8
      ? (expandUpcE(digits) ?? digits)
      : digits;
  return expanded.padStart(14, "0");
}

/** Devuelve true si ambos strings representan el mismo GTIN (ignorando ceros iniciales). */
export function sameGtin(a: string | null | undefined, b: string | null | undefined): boolean {
  const ca = canonicalGtin(a);
  const cb = canonicalGtin(b);
  return ca !== null && cb !== null && ca === cb;
}

/** Normaliza texto de marca/nombre para comparación determinista de identidad. */
export function normalizeProductText(raw: string | null | undefined): string {
  return (raw ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
