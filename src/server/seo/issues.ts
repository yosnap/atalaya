import { createHash } from "node:crypto";
import type { Logger } from "pino";
import { z } from "zod";
import { evaluarIndexabilidad } from "../../shared/indexabilidad";
import type { SeoIssueSeverity } from "../../shared/seo";
import { IGNORED_CHECKS, OTHER_CHECK_CODE, SEO_CHECKS, checkDefinition } from "./checks";

/** Normaliza una URL para identificar el mismo problema aunque llegue escrita distinto. */
export function normalizeIssueUrl(entrada: string): string {
  let url: URL;
  try {
    url = new URL(entrada.trim());
  } catch {
    return entrada.trim().toLowerCase();
  }
  url.hash = "";
  url.searchParams.sort();
  let ruta = url.pathname;
  if (ruta.length > 1 && ruta.endsWith("/")) ruta = ruta.replace(/\/+$/, "") || "/";
  const consulta = url.searchParams.toString();
  // `URL` ya pone en minúsculas esquema y host y quita el puerto por defecto.
  return `${url.protocol}//${url.host}${ruta}${consulta ? `?${consulta}` : ""}`;
}

/** SHA-256 en hexadecimal de `site_id | check_code | url normalizada`. */
export function issueFingerprint(siteId: string, checkCode: string, url: string): string {
  return createHash("sha256").update(`${siteId}|${checkCode}|${normalizeIssueUrl(url)}`).digest("hex");
}

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";

/** `iss_` más los 20 primeros caracteres de la codificación base32 (a-z2-7) del fingerprint. */
export function issuePublicId(fingerprintHex: string): string {
  const bytes = Buffer.from(fingerprintHex, "hex");
  let bits = 0;
  let valor = 0;
  let salida = "";
  for (const byte of bytes) {
    valor = (valor << 8) | byte;
    bits += 8;
    while (bits >= 5 && salida.length < 20) {
      salida += BASE32[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
    if (salida.length === 20) break;
  }
  return `iss_${salida}`;
}

const paginaSchema = z.looseObject({
  url: z.string().min(1),
  status_code: z.number().optional(),
  resource_type: z.string().optional(),
  checks: z.record(z.string(), z.unknown()).optional(),
  x_robots_tag: z.string().nullish().catch(undefined),
  meta: z.looseObject({ title: z.string().nullish(), canonical: z.string().nullish().catch(undefined), robots: z.string().nullish().catch(undefined) }).optional(),
});

/** ¿La canonical de la página apunta a otra URL distinta de la suya? Una canonical ilegible no cuenta. */
function canonicalApuntaAOtra(url: string, canonical: string | null | undefined): boolean {
  if (!canonical || canonical.trim() === "") return false;
  try {
    return normalizeIssueUrl(new URL(canonical.trim(), url).toString()) !== normalizeIssueUrl(url);
  } catch {
    return false;
  }
}

/** Página de la auditoría tal como la devuelve `on_page/pages`: se valida y el texto de fuera es dato. */
export type AuditPage = z.infer<typeof paginaSchema>;
export const parseAuditPage = (valor: unknown): AuditPage | undefined => {
  const r = paginaSchema.safeParse(valor);
  return r.success ? r.data : undefined;
};

export interface IssueCandidate {
  fingerprint: string;
  publicId: string;
  checkCode: string;
  severity: SeoIssueSeverity;
  url: string;
  detail: Record<string, unknown>;
  /** Problema de contenido en una página que no se puede indexar: no cuenta como abierto (se guarda `excluido`). */
  paginaNoIndexable?: boolean;
}

export interface AuditAnalysis {
  issues: IssueCandidate[];
  pages: number;
  /** URLs normalizadas de las páginas rastreadas. */
  crawledUrls: string[];
  healthScore: number | null;
  unknownCodes: string[];
}

const PESO: Record<SeoIssueSeverity, number> = { critica: 1, alta: 0.5, media: 0, baja: 0 };

/**
 * Puntuación de salud (0 a 100): cada página con algún problema crítico resta 1 y cada página con alguno alto
 * (y ninguno crítico) resta 0,5, sobre el total de páginas. Los problemas medios y bajos no restan.
 */
export function healthScoreOf(pages: number, criticalPages: number, highPages: number): number | null {
  if (pages <= 0) return null;
  const penalizacion = (criticalPages * PESO.critica + highPages * PESO.alta) / pages;
  return Math.max(0, Math.min(100, Math.round(100 * (1 - penalizacion))));
}

/** Convierte las páginas de una auditoría en problemas con identificador estable y calcula la puntuación. */
export function analyzeAudit(siteId: string, paginas: AuditPage[], logger?: Logger): AuditAnalysis {
  const issues = new Map<string, IssueCandidate>();
  const desconocidos = new Set<string>();
  const urls = new Set<string>();
  let criticas = 0;
  let altas = 0;
  let total = 0;
  for (const pagina of paginas) {
    if (pagina.resource_type !== undefined && pagina.resource_type !== "html") continue;
    total += 1;
    urls.add(normalizeIssueUrl(pagina.url));
    const encontrados: { code: string; detail: Record<string, unknown> }[] = [];
    const otros: string[] = [];
    for (const [clave, valor] of Object.entries(pagina.checks ?? {})) {
      if (typeof valor !== "boolean" || IGNORED_CHECKS.has(clave)) continue;
      const def = SEO_CHECKS.get(clave);
      if (def) {
        if (valor === def.problemWhen) encontrados.push({ code: def.code, detail: {} });
      } else if (valor) {
        desconocidos.add(clave);
        otros.push(clave);
      }
    }
    const nombresChecks = Object.entries(pagina.checks ?? {}).filter(([, v]) => v === true).map(([k]) => k);
    const indexabilidad = evaluarIndexabilidad({ statusCode: pagina.status_code, canonicalOtra: canonicalApuntaAOtra(pagina.url, pagina.meta?.canonical), robots: [pagina.meta?.robots, pagina.x_robots_tag].filter(Boolean).join(","), checks: nombresChecks });
    if (otros.length > 0) encontrados.push({ code: OTHER_CHECK_CODE, detail: { checks: otros.sort().slice(0, 30) } });
    let peor: SeoIssueSeverity | undefined;
    for (const e of encontrados) {
      const def = checkDefinition(e.code)!;
      const detail: Record<string, unknown> = { ...e.detail };
      if (pagina.status_code !== undefined) detail.statusCode = pagina.status_code;
      if (pagina.meta?.title) detail.title = pagina.meta.title.slice(0, 200);
      const url = pagina.url.slice(0, 2048);
      const fingerprint = issueFingerprint(siteId, def.code, url);
      const candidato: IssueCandidate = { fingerprint, publicId: issuePublicId(fingerprint), checkCode: def.code, severity: def.severity, url, detail };
      // Solo el contenido deja de contar en una página no indexable; los fallos técnicos (un 404, un noindex) siguen abiertos.
      if (def.tipo === "contenido" && indexabilidad.indexable === false) {
        candidato.paginaNoIndexable = true;
        detail.exclusion = "no-indexable";
        if (indexabilidad.motivo) detail.motivoNoIndexable = indexabilidad.motivo;
      }
      issues.set(fingerprint, candidato);
      if (candidato.paginaNoIndexable) continue;
      if (def.severity === "critica") peor = "critica";
      else if (def.severity === "alta" && peor !== "critica") peor = "alta";
    }
    if (peor === "critica") criticas += 1;
    else if (peor === "alta") altas += 1;
  }
  if (desconocidos.size > 0) logger?.warn({ evento: "seo.auditoria.comprobaciones_desconocidas", siteId, codigos: [...desconocidos].sort().slice(0, 50) }, "DataForSEO devolvió comprobaciones que el catálogo no conoce; se agrupan en «otro»");
  return { issues: [...issues.values()], pages: total, crawledUrls: [...urls], healthScore: healthScoreOf(total, criticas, altas), unknownCodes: [...desconocidos].sort() };
}
