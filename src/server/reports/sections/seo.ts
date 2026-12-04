import type { ReportSectionView } from "../../../shared/report-view-schema";
import { addDays, dayInZone } from "../../../shared/sync-schema";
import { ranksFreshness, searchConsoleView } from "../../seo/read-model";
import { actualizadoEl, peorFrescura, vistaFrescura, type SectionContext } from "./shared";

type Vista = Extract<ReportSectionView, { seccion: "seo" }>;

const DIA_MS = 86_400_000;

/** Días emparejados entre el rango del informe y el anterior: solo se suman los días con dato en ambos
 *  (Search Console cierra con retraso; sin emparejar, el actual saldría siempre mejor). Sin días comunes: `null`. */
function paresEmparejados(
  dias: { date: string; clicks: number; impressions: number }[],
  diasAnteriores: { date: string; clicks: number; impressions: number }[],
  desfaseDias: number,
): { clics: number; impresiones: number } | null {
  const mapa = new Map(diasAnteriores.map((d) => [d.date, d]));
  let clics = 0;
  let impresiones = 0;
  let diasComunes = 0;
  for (const dia of dias) {
    const previo = mapa.get(addDays(dia.date, -desfaseDias));
    if (!previo) continue;
    diasComunes += 1;
    clics += dia.clicks;
    impresiones += dia.impressions;
  }
  return diasComunes === 0 ? null : { clics, impresiones };
}

/** Posición media y palabras con posición del último día con dato del rango, entre palabras activas. */
async function posicionesDelRango(
  ctx: SectionContext,
  desde: string,
  hasta: string,
): Promise<{ posicionMedia: number | null; palabrasConPosicion: number; ultimoDia: string | null }> {
  const filas = await ctx.data.seoRanks.list(ctx.siteId, desde, hasta, 5000);
  const activas = new Set((await ctx.data.seo.listKeywords(ctx.siteId)).filter((k) => k.active).map((k) => k.id));
  const delRango = filas.filter((f) => activas.has(f.keywordId));
  const ultimoDia = delRango.map((f) => f.date).sort().at(-1) ?? null;
  if (!ultimoDia) return { posicionMedia: null, palabrasConPosicion: 0, ultimoDia: null };
  const delDia = delRango.filter((f) => f.date === ultimoDia && f.position !== null);
  if (delDia.length === 0) return { posicionMedia: null, palabrasConPosicion: 0, ultimoDia };
  const media = delDia.reduce((t, f) => t + (f.position ?? 0), 0) / delDia.length;
  return { posicionMedia: Math.round(media * 10) / 10, palabrasConPosicion: delDia.length, ultimoDia };
}

/** Sección SEO con el rango del informe y su periodo anterior emparejado. Módulo apagado: se omite sin calcular. */
export async function composeSeo(c: SectionContext): Promise<Vista | undefined> {
  if (!(await c.data.modules.isActive("seo", c.siteId))) return undefined;
  const n = Math.round((Date.parse(`${c.rango.hasta}T00:00:00Z`) - Date.parse(`${c.rango.desde}T00:00:00Z`)) / DIA_MS) + 1;
  const rangoAnterior = { desde: addDays(c.rango.desde, -n), hasta: addDays(c.rango.desde, -1) };

  const [problemas, gsc, gscAnterior, posicionActual, posicionAnterior] = await Promise.all([
    c.data.seoIssues.openCounts(c.siteId),
    searchConsoleView(c.data, c.siteId, { from: c.rango.desde, to: c.rango.hasta }, c.ahora),
    searchConsoleView(c.data, c.siteId, { from: rangoAnterior.desde, to: rangoAnterior.hasta }, c.ahora),
    posicionesDelRango(c, c.rango.desde, c.rango.hasta),
    posicionesDelRango(c, rangoAnterior.desde, rangoAnterior.hasta),
  ]);

  const pares = paresEmparejados(gsc.days, gscAnterior.days, n);
  const anterior: Vista["anterior"] = pares
    ? { clics: pares.clics, impresiones: pares.impresiones, posicionMedia: posicionAnterior.posicionMedia }
    : null;

  const ultimoDiaRanks = posicionActual.ultimoDia ?? dayInZone(c.ahora, "Europe/Madrid");
  const frescuraRanks = await ranksFreshness(c.data, c.siteId, ultimoDiaRanks, c.ahora);
  const frescura = peorFrescura([frescuraRanks, gsc.freshness]);
  return {
    seccion: "seo",
    actualizadoEl: actualizadoEl(frescura),
    frescura: vistaFrescura(frescura),
    problemasAbiertos: { critica: problemas.critica, alta: problemas.alta, media: problemas.media, baja: problemas.baja },
    posicionMedia: posicionActual.posicionMedia,
    palabrasConPosicion: posicionActual.palabrasConPosicion,
    searchConsole: { clics: gsc.totals.clicks, impresiones: gsc.totals.impressions },
    anterior,
  };
}