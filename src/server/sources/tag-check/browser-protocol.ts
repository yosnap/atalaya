import { z } from "zod";

/**
 * Contrato entre el trabajador y el subproceso del navegador, y la lista de destinos permitidos.
 * No importa `playwright-core`: lo usan tanto el trabajador (que lanza el hijo) como el hijo.
 */

/** Tiempo máximo de una página dentro del navegador. */
export const BROWSER_PAGE_TIMEOUT_MS = 30_000;
/** Tiempo máximo del subproceso entero (arranque del navegador, página y cierre). */
export const BROWSER_PROCESS_TIMEOUT_MS = 45_000;
/** Espera tras la carga para que las etiquetas envíen su primera visita. */
export const BROWSER_SETTLE_MS = 4_000;
/** Tope de lo que el hijo puede escribir por su salida; más es un fallo, no un resultado. */
export const MAX_CHILD_OUTPUT_BYTES = 64 * 1024;

/** Hosts de las etiquetas que se dejan salir, además del de la página. Un `*.` admite subdominios (no el dominio pelado). */
export const TAG_HOST_PATTERNS = [
  "www.googletagmanager.com",
  "www.google-analytics.com",
  "*.analytics.google.com",
  "www.clarity.ms",
  "*.clarity.ms",
] as const;

/** El mismo sitio con o sin `www.`: `ejemplo.com` da `www.ejemplo.com` y al revés. Es el único otro host que se admite. */
export function wwwVariant(host: string): string {
  const h = host.toLowerCase();
  return h.startsWith("www.") ? h.slice(4) : `www.${h}`;
}

/** `true` si el host es el de la página o encaja con la lista de hosts de etiquetas. Lista de permitidos, no de bloqueo. */
export function isAllowedHost(host: string, pageHost: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (h === pageHost.toLowerCase() || h === wwwVariant(pageHost)) return true;
  return TAG_HOST_PATTERNS.some((patron) => (patron.startsWith("*.") ? h.endsWith(patron.slice(1)) && h.length > patron.length - 1 : h === patron));
}

/**
 * Reglas del resolutor de Chromium (`--host-resolver-rules`): la página se fija a la IP ya validada, los hosts de
 * etiquetas resuelven con normalidad y cualquier otro nombre no se resuelve. El orden importa: la primera regla que
 * encaja decide. Una IP literal no pasa por el resolutor; esa la corta la interceptación de peticiones.
 */
export function buildHostResolverRules(pageHost: string, ip: string, extra: Record<string, string> = {}, variantIp?: string): string {
  const asignaciones = Object.entries(extra).map(([host, destino]) => `MAP ${host} ${destino}`);
  const excluidos = TAG_HOST_PATTERNS.map((p) => `EXCLUDE ${p}`);
  const destino = ip.includes(":") ? `[${ip}]` : ip;
  const variante = variantIp ? [`MAP ${wwwVariant(pageHost)} ${variantIp.includes(":") ? `[${variantIp}]` : variantIp}`] : [];
  return [...asignaciones, ...excluidos, `MAP ${pageHost} ${destino}`, ...variante, "MAP * ~NOTFOUND"].join(", ");
}

export const browserInputSchema = z
  .strictObject({
    /** Página que se visita: HTTPS y del dominio de la web (ya validada por el trabajador). */
    url: z.url().max(2048).refine((u) => u.startsWith("https://"), "solo HTTPS"),
    /** IP pública ya validada con `lookupSeguro`; el navegador no resuelve el nombre de la página. */
    ip: z.string().min(2).max(45).regex(/^[0-9a-fA-F:.]+$/),
    /** IP pública ya validada de la variante con o sin `www.` de la página; sin ella, esa variante no se resuelve. */
    variantIp: z.string().min(2).max(45).regex(/^[0-9a-fA-F:.]+$/).optional(),
  });
export type BrowserInput = z.infer<typeof browserInputSchema>;

const idSchema = (patron: RegExp) => z.array(z.string().regex(patron)).max(10);

const tagResultSchema = z.strictObject({
  /** Hubo al menos una visita (o la carga del script, en GTM) hacia el destino de la etiqueta. */
  fired: z.boolean(),
  ids: idSchema(/^[A-Za-z0-9_-]{4,32}$/),
  /** Alguna visita llevaba el consentimiento de analítica denegado (por ejemplo `gcs=G100`). */
  consentDenied: z.boolean(),
});

/** Lo único que devuelve el hijo: cifras y booleanos, nunca texto de la página. */
export const browserOutputSchema = z.strictObject({
  ok: z.literal(true),
  finalStatus: z.number().int().min(100).max(599).nullable(),
  durationMs: z.number().int().min(0).max(120_000),
  tags: z.strictObject({ ga4: tagResultSchema, gtm: tagResultSchema, clarity: tagResultSchema }),
  /** Había un aviso de consentimiento reconocible (heurística por selectores de gestores conocidos). */
  consentBanner: z.boolean(),
  /** Peticiones abortadas por salirse de la lista de permitidos. */
  blockedRequests: z.number().int().min(0).max(100_000),
});
export type BrowserOutput = z.infer<typeof browserOutputSchema>;

export const browserFailureSchema = z.strictObject({
  ok: z.literal(false),
  /** Código acotado, nunca el mensaje del navegador. */
  code: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/),
});
export type BrowserFailure = z.infer<typeof browserFailureSchema>;

export const browserResultSchema = z.discriminatedUnion("ok", [browserOutputSchema, browserFailureSchema]);
export type BrowserResult = z.infer<typeof browserResultSchema>;
