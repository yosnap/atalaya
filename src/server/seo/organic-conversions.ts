import { z } from "zod";
import { isModuleActive, type Database, type WorkspaceData } from "../db";
import { ORGANIC_LANDING_DIMENSION } from "../sources/ga4/queries";

export const ORGANIC_CONVERSIONS_NEEDS_ANALYTICS = "Requiere Analíticas";

export const organicConversionsInputSchema = z.object({
  siteId: z.uuid(),
  from: z.iso.date(),
  to: z.iso.date(),
});

export interface OrganicPageRow {
  /** Ruta normalizada que une las dos fuentes. */
  path: string;
  clicks: number;
  impressions: number;
  sessions: number;
  keyEvents: number;
  revenue: number;
}

export interface OrganicConversionsView {
  status: "ok" | "requiere_analiticas";
  notice?: string;
  rows: OrganicPageRow[];
}

/**
 * Ruta comparable de una URL de Search Console (completa) o de una página de entrada de GA4 (ruta con
 * parámetros): sin esquema, host, parámetros ni ancla, sin barra final y en minúsculas. El texto viene de
 * fuera y solo se usa como clave de unión.
 */
export function normalizePagePath(valor: string): string | null {
  const texto = valor.trim();
  if (texto === "" || texto === "(not set)") return null;
  let ruta: string;
  try {
    ruta = /^https?:\/\//i.test(texto) ? new URL(texto).pathname : new URL(texto.startsWith("/") ? texto : `/${texto}`, "https://x.invalid").pathname;
  } catch {
    return null;
  }
  try {
    ruta = decodeURI(ruta);
  } catch {
    // Una secuencia mal codificada se deja tal cual.
  }
  ruta = ruta.toLowerCase().replace(/\/{2,}/g, "/");
  return ruta.length > 1 ? ruta.replace(/\/+$/, "") || "/" : "/";
}

/**
 * Cruce de SEO con GA4: une por ruta normalizada las páginas de Search Console con las conversiones del
 * tráfico orgánico. Con Analíticas apagado no devuelve datos y avisa de que lo requiere.
 */
export async function organicConversions(
  deps: { db: Database; getData: (workspaceId: string) => WorkspaceData },
  workspaceId: string,
  entrada: z.input<typeof organicConversionsInputSchema>,
): Promise<OrganicConversionsView> {
  const { siteId, from, to } = organicConversionsInputSchema.parse(entrada);
  if (!(await isModuleActive(deps.db, { workspaceId, siteId, module: "analiticas" }))) {
    return { status: "requiere_analiticas", notice: ORGANIC_CONVERSIONS_NEEDS_ANALYTICS, rows: [] };
  }
  const metrics = deps.getData(workspaceId).metrics;
  const [gsc, ga4] = await Promise.all([
    metrics.query({ siteId, module: "seo", sharedSource: true, source: "search_console", from, to }),
    metrics.query({ siteId, module: "analiticas", source: "ga4", from, to }),
  ]);
  const filas = new Map<string, OrganicPageRow>();
  const de = (ruta: string): OrganicPageRow => {
    let f = filas.get(ruta);
    if (!f) filas.set(ruta, (f = { path: ruta, clicks: 0, impressions: 0, sessions: 0, keyEvents: 0, revenue: 0 }));
    return f;
  };
  for (const p of gsc.rows) {
    if (p.dimensionKey !== "pagina") continue;
    const ruta = normalizePagePath(p.dimensionValue);
    if (!ruta) continue;
    if (p.metric === "clics") de(ruta).clicks += p.value;
    else if (p.metric === "impresiones") de(ruta).impressions += p.value;
  }
  for (const p of ga4.rows) {
    if (p.dimensionKey !== ORGANIC_LANDING_DIMENSION) continue;
    const ruta = normalizePagePath(p.dimensionValue);
    if (!ruta) continue;
    if (p.metric === "sesiones") de(ruta).sessions += p.value;
    else if (p.metric === "eventos_clave") de(ruta).keyEvents += p.value;
    else if (p.metric === "ingresos") de(ruta).revenue += p.value;
  }
  const rows = [...filas.values()].sort((a, b) => b.keyEvents - a.keyEvents || b.clicks - a.clicks || a.path.localeCompare(b.path));
  return { status: "ok", rows };
}
