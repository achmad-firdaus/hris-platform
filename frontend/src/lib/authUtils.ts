/**
 * Decode JWT payload (no verification; backend is authoritative).
 * Used only for role visibility.
 */
export function decodeJwtPayload(token: string | null): Record<string, unknown> | null {
  if (!token || typeof token !== "string") return null;
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const payloadB64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = payloadB64.padEnd(
      payloadB64.length + ((4 - (payloadB64.length % 4)) % 4),
      "="
    );
    const json = atob(padded);
    return JSON.parse(
      decodeURIComponent(
        [...json]
          .map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))
          .join("")
      )
    ) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function getRoleFromToken(token: string | null): string | null {
  const payload = decodeJwtPayload(token);
  const role = payload?.role;
  return typeof role === "string" ? role : null;
}

export function getMustChangePasswordFromToken(token: string | null): boolean {
  const payload = decodeJwtPayload(token);
  return payload?.must_change_password === true;
}
