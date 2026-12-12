import { z } from "zod";

/** Intervalo de comprobación de Uptime, en minutos: mínimo, máximo y valor por defecto. */
export const UPTIME_INTERVALO_MIN = 5;
export const UPTIME_INTERVALO_MAX = 60;
export const UPTIME_INTERVALO_DEFECTO = 10;
/** Fallos seguidos que, con la comprobación de confirmación, abren un incidente. */
export const UPTIME_FALLOS_PARA_INCIDENTE = 3;
/** Días que se conservan las comprobaciones. */
export const UPTIME_RETENCION_DIAS = 90;
/** Páginas vigiladas activas por web en Core Web Vitals. */
export const CWV_MAX_URLS = 25;
/** Peticiones a PageSpeed por página y día como máximo, acertadas o no. */
export const CWV_MAX_INTENTOS_DIA = 3;
/** Vida máxima del trabajo de CWV en la cola, en segundos; tras ella pg-boss lo da por caducado. */
export const CWV_TRABAJO_EXPIRA_S = 900;
/** Tiempo tras el cual el trabajo deja de pedir páginas nuevas (deja margen para la petición en vuelo); el resto queda para la siguiente pasada. */
export const CWV_PRESUPUESTO_MS = 600_000;

export const intervaloUptimeSchema = z.number().int().min(UPTIME_INTERVALO_MIN, `El intervalo mínimo es de ${UPTIME_INTERVALO_MIN} minutos.`).max(UPTIME_INTERVALO_MAX, `El intervalo máximo es de ${UPTIME_INTERVALO_MAX} minutos.`);

export const RANGOS_UPTIME = ["24h", "7d", "30d", "90d"] as const;
export type RangoUptime = (typeof RANGOS_UPTIME)[number];
export const RANGO_UPTIME_DEFECTO: RangoUptime = "30d";

/** Rango de la URL; un valor desconocido cae al valor por defecto sin error. */
export const busquedaUptimeSchema = z.object({
  rango: z.enum(RANGOS_UPTIME).catch(RANGO_UPTIME_DEFECTO).default(RANGO_UPTIME_DEFECTO),
});
export type BusquedaUptime = z.infer<typeof busquedaUptimeSchema>;

export const ETIQUETA_RANGO_UPTIME: Record<RangoUptime, string> = { "24h": "24 horas", "7d": "7 días", "30d": "30 días", "90d": "90 días" };

/** Umbrales oficiales de Core Web Vitals y de laboratorio de Lighthouse: bueno hasta el primero, mejorable hasta el segundo. */
export const UMBRALES_CWV = {
  fcp: [1800, 3000],
  lcp: [2500, 4000],
  cls: [0.1, 0.25],
  ttfb: [800, 1800],
  tbt: [200, 600],
  si: [3400, 5800],
} as const;
export type MetricaCwv = keyof typeof UMBRALES_CWV;
export const METRICAS_CWV = Object.keys(UMBRALES_CWV) as MetricaCwv[];

export type VeredictoCwv = "bueno" | "mejorable" | "deficiente" | "sin-dato";

export function veredictoCwv(metrica: MetricaCwv, valor: number | null): VeredictoCwv {
  if (valor === null) return "sin-dato";
  const [bueno, mejorable] = UMBRALES_CWV[metrica];
  return valor <= bueno ? "bueno" : valor <= mejorable ? "mejorable" : "deficiente";
}

/** Etiqueta textual de las tarjetas: «Bueno» o «Necesita mejorar» (el color nunca es la única señal). */
export function etiquetaCwv(v: VeredictoCwv): string {
  return v === "bueno" ? "Bueno" : v === "sin-dato" ? "Sin dato" : "Necesita mejorar";
}

/** Una URL pasa si LCP, CLS y TBT (las tres de la superficie PASS/FAIL) están en «bueno». Sin ninguna de ellas, no hay veredicto. */
export function pasaCwv(lecturas: { lcp: number | null; cls: number | null; tbt: number | null }): "PASS" | "FAIL" | null {
  const v = [veredictoCwv("lcp", lecturas.lcp), veredictoCwv("cls", lecturas.cls), veredictoCwv("tbt", lecturas.tbt)];
  if (v.every((x) => x === "sin-dato")) return null;
  return v.every((x) => x === "bueno" || x === "sin-dato") ? "PASS" : "FAIL";
}

/**
 * Normaliza una página a vigilar: solo HTTPS, sin credenciales, puerto ni fragmento, y dentro del dominio guardado de
 * la web (con o sin `www.`). Devuelve la URL canónica o el motivo del rechazo, que se muestra junto al campo.
 */
export function normalizarUrlVigilada(bruto: string, dominio: string): { ok: true; url: string } | { ok: false; error: string } {
  const texto = bruto.trim();
  if (texto === "") return { ok: false, error: "Escribe la dirección de la página." };
  let url: URL;
  try {
    url = new URL(texto.includes("://") ? texto : `https://${texto}`);
  } catch {
    return { ok: false, error: "Esa dirección no es válida. Escríbela completa, por ejemplo https://ejemplo.es/precios." };
  }
  if (url.protocol !== "https:") return { ok: false, error: "Solo se pueden vigilar páginas con HTTPS." };
  if (url.username !== "" || url.password !== "") return { ok: false, error: "La dirección no puede llevar usuario ni contraseña." };
  if (url.port !== "" && url.port !== "443") return { ok: false, error: "La dirección no puede llevar un puerto distinto del 443." };
  const anfitrion = url.hostname.toLowerCase();
  if (anfitrion !== dominio && anfitrion !== `www.${dominio}`) return { ok: false, error: `La página debe ser de ${dominio}.` };
  url.hash = "";
  const canonica = url.href;
  if (canonica.length > 2048) return { ok: false, error: "La dirección es demasiado larga." };
  return { ok: true, url: canonica };
}

// ---- Tipos que viajan del servidor al panel (fechas en ISO UTC) ----

export interface ComprobacionUptimeUi {
  id: string;
  checkedAt: string;
  ok: boolean;
  statusCode: number | null;
  responseMs: number | null;
  error: string | null;
  confirmation: boolean;
}

export interface IncidenteUptimeUi {
  id: string;
  openedAt: string;
  closedAt: string | null;
  reason: string;
}

export interface CuboUptimeUi {
  desde: string;
  total: number;
  correctas: number;
  respuestaMs: number | null;
}

export interface PaginaVigiladaUi {
  id: string;
  url: string;
  lectura: {
    day: string;
    fcpMs: number | null;
    lcpMs: number | null;
    cls: number | null;
    ttfbMs: number | null;
    tbtMs: number | null;
    siMs: number | null;
    score: number | null;
  } | null;
}

export const entradaUptime = z.object({ siteId: z.uuid(), rango: z.enum(RANGOS_UPTIME).default(RANGO_UPTIME_DEFECTO) });
export const entradaIntervaloUptime = z.object({ siteId: z.uuid(), minutos: intervaloUptimeSchema });
export const entradaPaginaVigilada = z.object({ siteId: z.uuid(), url: z.string().trim().max(2048) });
export const entradaQuitarPaginaVigilada = z.object({ siteId: z.uuid(), id: z.uuid() });
