/**
 * Cabeceras de todo lo que cuelga de `/informe/*`: sin referer (el token va en la ruta), sin caché, sin
 * indexar, sin marcos y con una política de contenido que no admite ningún origen de terceros.
 */
export const REPORT_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");

export function reportHeaders(config: { production: boolean } = { production: false }): Record<string, string> {
  const cabeceras: Record<string, string> = {
    "referrer-policy": "no-referrer",
    "cache-control": "no-store",
    "x-robots-tag": "noindex, nofollow",
    "content-security-policy": REPORT_CSP,
    "x-frame-options": "DENY",
    "x-content-type-options": "nosniff",
  };
  if (config.production) cabeceras["strict-transport-security"] = "max-age=31536000; includeSubDomains";
  return cabeceras;
}

export const isReportPath = (pathname: string): boolean => pathname === "/informe" || pathname.startsWith("/informe/");
