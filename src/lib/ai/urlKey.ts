/** Clave canónica de URL para comparar citas (host sin www, sin hash, sin utm, sin barra final). */
export function normalizeUrlKey(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = "";
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
    for (const key of [...u.searchParams.keys()]) {
      if (key.toLowerCase().startsWith("utm_")) u.searchParams.delete(key);
    }
    const path = u.pathname.replace(/\/+$/, "");
    const search = u.searchParams.toString();
    return `${u.protocol}//${u.host}${path}${search ? `?${search}` : ""}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}
