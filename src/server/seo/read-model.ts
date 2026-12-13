import { externo } from "../../shared/analytics-api-schema";
import { normalizeKeyword, SEO_ISSUE_SEVERITIES, type SeoIssueSeverity } from "../../shared/seo";
import { addDays, dayInZone } from "../../shared/sync-schema";
import type { WorkspaceData } from "../db";
import type { SeoAuditSummary, SeoKeywordSummary } from "../db/repositories/seo";
import { checkDefinition } from "./checks";
import type { SeoIssueSummary } from "../db/repositories/seo-issues";
import type { SeoRankRow } from "../db/repositories/seo-ranks";
import { CRUX_SOURCE } from "../sources/crux/reader";
import { PAGESPEED_SOURCE } from "../sources/pagespeed/run";
import { RANKS_SOURCE } from "../sources/dataforseo/ranks-job";
import { INSPECTION_SOURCE } from "../sources/search-console/inspection";
import { GSC_DELAY_DAYS, GSC_TIME_ZONE, OTHERS_LABEL } from "../sources/search-console/queries";
import { SITEMAPS_SOURCE } from "../sources/search-console/sitemaps";
import { sourceFreshness, type Freshness } from "./freshness";

/**
 * Modelo de lectura del módulo SEO: un solo sitio que comparten la API REST, el MCP y las pantallas. Lo que
 * viene de fuera (palabras clave, direcciones, texto de las páginas auditadas, rutas de sitemaps) sale solo bajo
 * `datosExternos`. Nunca sale una credencial: este módulo no las lee.
 */

const iso = (fecha: Date | null): string | null => (fecha ? fecha.toISOString() : null);
const hoyMadrid = (ahora: Date) => dayInZone(ahora, "web:Europe/Madrid");

/** Rango pedido o, por omisión, los últimos `dias` días hasta hoy en Madrid. */
export function seoRange(entrada: { from?: string; to?: string }, ahora: Date, dias = 28): { from: string; to: string } {
  const to = entrada.to ?? hoyMadrid(ahora);
  return { from: entrada.from ?? addDays(to, -(dias - 1)), to };
}

/**
 * Rango de Search Console: sus días están en la zona de Los Ángeles y llegan con `GSC_DELAY_DAYS` de retraso, así
 * que, sin `to`, la ventana termina en el último día que Google ya puede haber publicado.
 */
export function gscRange(entrada: { from?: string; to?: string }, ahora: Date, dias = 28): { from: string; to: string } {
  const to = entrada.to ?? addDays(dayInZone(ahora, `gsc:${GSC_TIME_ZONE}`), -GSC_DELAY_DAYS);
  return { from: entrada.from ?? addDays(to, -(dias - 1)), to };
}

/** Días de tolerancia antes de dar por desfasado cada bloque. */
const TOLERANCIA = { cwv: 8, posiciones: 2, searchConsole: 2 } as const;

/** Frescura de los Core Web Vitals de campo (CrUX). */
export async function cwvFreshness(data: WorkspaceData, siteId: string, puntos: CwvPoint[], ahora: Date): Promise<Freshness> {
  const ultimoDia = puntos.map((p) => p.date).sort().at(-1) ?? null;
  return sourceFreshness(data, siteId, { source: CRUX_SOURCE, ultimoDia, referencia: hoyMadrid(ahora), toleranciaDias: TOLERANCIA.cwv });
}

/** Frescura de las posiciones a partir del último día con filas de las palabras activas. */
export async function ranksFreshness(data: WorkspaceData, siteId: string, ultimoDia: string | null, ahora: Date): Promise<Freshness> {
  return sourceFreshness(data, siteId, { source: RANKS_SOURCE, ultimoDia, referencia: hoyMadrid(ahora), toleranciaDias: TOLERANCIA.posiciones, funcion: "posiciones" });
}

export const serializeKeyword = (k: SeoKeywordSummary) => ({
  id: k.id,
  siteId: k.siteId,
  locationCode: k.locationCode,
  languageCode: k.languageCode,
  device: k.device,
  active: k.active,
  createdAt: k.createdAt.toISOString(),
  ...externo({ keyword: k.keyword }),
});

export const serializeAudit = (a: SeoAuditSummary) => ({
  id: a.id,
  siteId: a.siteId,
  status: a.status,
  maxPages: a.maxPages,
  javascript: a.javascript,
  pagesCrawled: a.pagesCrawled,
  healthScore: a.healthScore,
  costUsd: a.costUsd,
  requestedAt: a.requestedAt.toISOString(),
  finishedAt: iso(a.finishedAt),
  errorCode: a.errorCode,
});

export const serializeIssue = (i: SeoIssueSummary) => ({
  id: i.publicId,
  siteId: i.siteId,
  checkCode: i.checkCode,
  severity: i.severity,
  // Quién lo arregla (contenido o técnico), derivado del catálogo: cambio aditivo para REST y MCP.
  tipo: checkDefinition(i.checkCode)?.tipo ?? "tecnico",
  status: i.status,
  firstSeenAt: i.firstSeenAt.toISOString(),
  lastSeenAt: i.lastSeenAt.toISOString(),
  resolvedAt: iso(i.resolvedAt),
  ...externo({ url: i.url, detail: i.detail }),
});

export const serializeRank = (r: SeoRankRow) => ({
  keywordId: r.keywordId,
  date: r.date,
  position: r.position,
  serpFeatures: r.serpFeatures,
  ...externo({ url: r.url }),
});

/** Filas de posiciones que devuelve una lectura como máximo; si hay más, se avisa con `truncated`. */
export const SEO_RANKS_LIMIT = 5000;

/** Posiciones de un rango con aviso de recorte y frescura de la última lectura. */
export async function ranksView(data: WorkspaceData, siteId: string, rango: { from: string; to: string }, ahora: Date = new Date()) {
  const filas = await data.seoRanks.list(siteId, rango.from, rango.to, SEO_RANKS_LIMIT + 1);
  const reciente = await data.seoRanks.list(siteId, addDays(hoyMadrid(ahora), -7), hoyMadrid(ahora), 1);
  return { rows: filas.slice(0, SEO_RANKS_LIMIT).map(serializeRank), truncated: filas.length > SEO_RANKS_LIMIT, freshness: await ranksFreshness(data, siteId, reciente[0]?.date ?? null, ahora) };
}

export interface CwvPoint {
  device: string;
  lcp: number | null;
  inp: number | null;
  cls: number | null;
  date: string;
}

/** Último valor de Core Web Vitals (CrUX) por dispositivo; sin lectura, la lista sale vacía. */
export async function latestCwv(data: WorkspaceData, siteId: string, ahora: Date): Promise<CwvPoint[]> {
  const to = hoyMadrid(ahora);
  const lectura = await data.metrics.query({ siteId, module: "seo", source: CRUX_SOURCE, from: addDays(to, -45), to });
  const porDispositivo = new Map<string, CwvPoint>();
  for (const fila of [...lectura.rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const actual = porDispositivo.get(fila.dimensionValue) ?? { device: fila.dimensionValue, lcp: null, inp: null, cls: null, date: fila.date };
    if (fila.metric === "lcp_p75") actual.lcp = fila.value;
    else if (fila.metric === "inp_p75") actual.inp = fila.value;
    else if (fila.metric === "cls_p75") actual.cls = fila.value;
    actual.date = fila.date;
    porDispositivo.set(fila.dimensionValue, actual);
  }
  return [...porDispositivo.values()];
}

/** Medidas de laboratorio (PageSpeed) más recientes por página. */
export async function latestPageSpeed(data: WorkspaceData, siteId: string, ahora: Date) {
  const to = hoyMadrid(ahora);
  const lectura = await data.metrics.query({ siteId, module: "seo", source: PAGESPEED_SOURCE, from: addDays(to, -30), to });
  const paginas = new Map<string, { date: string; metrics: Record<string, number> }>();
  for (const f of [...lectura.rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const p = paginas.get(f.dimensionValue) ?? { date: f.date, metrics: {} };
    p.metrics[f.metric] = f.value;
    p.date = f.date;
    paginas.set(f.dimensionValue, p);
  }
  return [...paginas].map(([url, p]) => ({ date: p.date, metrics: p.metrics, ...externo({ url }) }));
}

/** Totales diarios de Search Console (sin dimensión) y sus 10 mejores consultas y páginas del rango. */
export async function searchConsoleView(data: WorkspaceData, siteId: string, rango: { from: string; to: string }, ahora: Date = new Date()) {
  const lectura = await data.metrics.query({ siteId, module: "seo", sharedSource: true, source: "search_console", from: rango.from, to: rango.to });
  const diario = new Map<string, { date: string; clicks: number; impressions: number }>();
  const consultas = new Map<string, { clicks: number; impressions: number }>();
  const paginas = new Map<string, { clicks: number; impressions: number }>();
  for (const f of lectura.rows) {
    if (f.metric !== "clics" && f.metric !== "impresiones") continue;
    if (f.dimensionKey === "") {
      const d = diario.get(f.date) ?? { date: f.date, clicks: 0, impressions: 0 };
      if (f.metric === "clics") d.clicks += f.value;
      else d.impressions += f.value;
      diario.set(f.date, d);
      continue;
    }
    const destino = f.dimensionKey === "consulta" ? consultas : f.dimensionKey === "pagina" ? paginas : undefined;
    if (!destino || f.dimensionValue === "(otros)") continue;
    const a = destino.get(f.dimensionValue) ?? { clicks: 0, impressions: 0 };
    if (f.metric === "clics") a.clicks += f.value;
    else a.impressions += f.value;
    destino.set(f.dimensionValue, a);
  }
  const mejores = (m: Map<string, { clicks: number; impressions: number }>) =>
    [...m].sort((a, b) => b[1].clicks - a[1].clicks || b[1].impressions - a[1].impressions).slice(0, 10).map(([valor, v]) => ({ ...v, ...externo({ value: valor }) }));
  const dias = [...diario.values()].sort((a, b) => a.date.localeCompare(b.date));
  const ultimoDia = dias.at(-1)?.date ?? null;
  const freshness = await sourceFreshness(data, siteId, {
    source: "search_console",
    ultimoDia,
    referencia: addDays(dayInZone(ahora, `gsc:${GSC_TIME_ZONE}`), -GSC_DELAY_DAYS),
    toleranciaDias: TOLERANCIA.searchConsole,
  });
  return {
    moduleActive: lectura.moduleActive,
    freshness,
    days: dias,
    totals: dias.reduce((t, d) => ({ clicks: t.clicks + d.clicks, impressions: t.impressions + d.impressions }), { clicks: 0, impressions: 0 }),
    topQueries: mejores(consultas),
    topPages: mejores(paginas),
  };
}

/** Filas por página de la lista completa de consultas. */
export const CONSULTAS_POR_PAGINA = 25;

export interface ConsultasViewOpciones {
  filtro?: string;
  orden?: "clics" | "impresiones" | "posicion";
  pagina?: number;
}

/**
 * Lista completa de consultas de Search Console del rango: todas las distintas que existen en el top-50 diario
 * guardado, con clics, impresiones, posición ponderada por impresiones y si la web ya las sigue. Solo del panel:
 * REST y MCP siguen con `searchConsoleView`, cuyo contrato no cambia. La posición es orientativa (top-50 diario).
 */
export async function consultasView(data: WorkspaceData, siteId: string, rango: { from: string; to: string }, opciones: ConsultasViewOpciones) {
  const lectura = await data.metrics.query({ siteId, module: "seo", sharedSource: true, source: "search_console", from: rango.from, to: rango.to });
  // Las impresiones de cada día hacen de peso de la posición: se leen antes de ponderar (como en el contexto del asesor).
  const impresionesPorDia = new Map<string, number>();
  for (const f of lectura.rows) {
    if (f.dimensionKey === "consulta" && f.metric === "impresiones" && f.dimensionValue !== OTHERS_LABEL) impresionesPorDia.set(`${f.dimensionValue}|${f.date}`, f.value);
  }
  const consultas = new Map<string, AcumuladoGsc>();
  for (const f of lectura.rows) {
    if (f.dimensionKey !== "consulta" || f.dimensionValue === OTHERS_LABEL) continue;
    const a = consultas.get(f.dimensionValue) ?? acumuladoVacio();
    consultas.set(f.dimensionValue, a);
    if (f.metric === "clics") a.clics += f.value;
    else if (f.metric === "impresiones") a.impresiones += f.value;
    else if (f.metric === "posicion") {
      const peso = impresionesPorDia.get(`${f.dimensionValue}|${f.date}`) ?? 1;
      a.posicionPonderada += f.value * peso;
      a.pesoPosicion += peso;
    }
  }
  const palabras = (await data.seo.listKeywords(siteId)).filter((k) => k.active);
  const idSeguidaPorTexto = new Map(palabras.map((k) => [k.keyword, k.id]));
  const filtro = (opciones.filtro ?? "").trim().toLowerCase();
  const orden = opciones.orden ?? "clics";
  let filas = [...consultas].map(([valor, a]) => {
    const normalizada = normalizeKeyword(valor);
    const idSeguida = (normalizada !== null ? idSeguidaPorTexto.get(normalizada) : undefined) ?? null;
    return {
      clics: a.clics,
      impresiones: a.impresiones,
      ctr: a.impresiones > 0 ? redondear(a.clics / a.impresiones, 4) : 0,
      posicion: a.pesoPosicion > 0 ? redondear(a.posicionPonderada / a.pesoPosicion, 1) : null,
      seguida: idSeguida !== null,
      keywordSeguidaId: idSeguida,
      ...externo({ value: valor }),
    };
  });
  if (filtro !== "") filas = filas.filter((f) => f.datosExternos.value.toLowerCase().includes(filtro));
  filas.sort((a, b) => {
    if (orden === "posicion") {
      const pa = a.posicion ?? Number.POSITIVE_INFINITY;
      const pb = b.posicion ?? Number.POSITIVE_INFINITY;
      return pa - pb || b.impresiones - a.impresiones || b.clics - a.clics;
    }
    const principal = orden === "impresiones" ? "impresiones" : "clics";
    return b[principal] - a[principal] || b.impresiones - a.impresiones || b.clics - a.clics;
  });
  const total = filas.length;
  const paginas = Math.max(1, Math.ceil(total / CONSULTAS_POR_PAGINA));
  const pagina = Math.min(Math.max(1, opciones.pagina ?? 1), paginas);
  return {
    filas: filas.slice((pagina - 1) * CONSULTAS_POR_PAGINA, pagina * CONSULTAS_POR_PAGINA),
    total,
    pagina,
    porPagina: CONSULTAS_POR_PAGINA,
    palabras: palabras.map((p) => ({ id: p.id, keyword: p.keyword })),
  };
}

/**
 * Contexto de Search Console para el asesor: no es la vista pública. Agrupa por consulta y por página a partir de las
 * mismas filas, con la posición ponderada por impresiones y ordenado por impresiones (no por clics), que es lo que
 * sirve para decidir. La posición es orientativa: se guarda el top-50 de cada día, así que el long tail no aparece.
 */
export const ADVISOR_CONSULTAS_LIMITE = 30;
export const ADVISOR_CASI_LO_TENGO_LIMITE = 15;
export const ADVISOR_PAGINAS_LIMITE = 15;
/** Franja en la que una consulta «casi» está: se ve, pero no se pulsa. Orientativa (ver nota de arriba). */
export const CASI_LO_TENGO_POSICIONES = { desde: 5, hasta: 20 } as const;

interface AcumuladoGsc {
  clics: number;
  impresiones: number;
  posicionPonderada: number;
  pesoPosicion: number;
}

const redondear = (valor: number, decimales: number): number => Math.round(valor * 10 ** decimales) / 10 ** decimales;

const acumuladoVacio = (): AcumuladoGsc => ({ clics: 0, impresiones: 0, posicionPonderada: 0, pesoPosicion: 0 });

const filaGsc = (valor: string, a: AcumuladoGsc) => ({
  clics: a.clics,
  impresiones: a.impresiones,
  ctr: a.impresiones > 0 ? redondear(a.clics / a.impresiones, 4) : 0,
  posicion: a.pesoPosicion > 0 ? redondear(a.posicionPonderada / a.pesoPosicion, 1) : null,
  valor,
});

/** Consultas y páginas de Search Console del rango, con totales, posición ponderada y la lista de «casi lo tengo». */
export async function searchConsoleContext(data: WorkspaceData, siteId: string, rango: { from: string; to: string }, ahora: Date = new Date()) {
  const lectura = await data.metrics.query({ siteId, module: "seo", sharedSource: true, source: "search_console", from: rango.from, to: rango.to });
  const consultas = new Map<string, AcumuladoGsc>();
  const paginas = new Map<string, AcumuladoGsc>();
  const destino = (dimensionKey: string): Map<string, AcumuladoGsc> | undefined => (dimensionKey === "consulta" ? consultas : dimensionKey === "pagina" ? paginas : undefined);
  const filas = lectura.rows.filter((f) => f.dimensionKey !== "" && f.dimensionValue !== "(otros)" && destino(f.dimensionKey));

  // Las impresiones de cada día hacen de peso de la posición: se leen antes de ponderar.
  const impresionesPorDia = new Map<string, number>();
  for (const f of filas) if (f.metric === "impresiones") impresionesPorDia.set(`${f.dimensionKey}|${f.dimensionValue}|${f.date}`, f.value);

  let clicsTotales = 0;
  let impresionesTotales = 0;
  for (const f of filas) {
    const acumulado = destino(f.dimensionKey)!;
    const a = acumulado.get(f.dimensionValue) ?? acumuladoVacio();
    acumulado.set(f.dimensionValue, a);
    if (f.metric === "clics") {
      a.clics += f.value;
      if (f.dimensionKey === "consulta") clicsTotales += f.value;
    } else if (f.metric === "impresiones") {
      a.impresiones += f.value;
      if (f.dimensionKey === "consulta") impresionesTotales += f.value;
    } else if (f.metric === "posicion") {
      const peso = impresionesPorDia.get(`${f.dimensionKey}|${f.dimensionValue}|${f.date}`) ?? 1;
      a.posicionPonderada += f.value * peso;
      a.pesoPosicion += peso;
    }
  }
  const porImpresiones = (m: Map<string, AcumuladoGsc>) => [...m].map(([valor, a]) => filaGsc(valor, a)).sort((a, b) => b.impresiones - a.impresiones);
  const todasLasConsultas = porImpresiones(consultas);
  const ultimoDia = filas.map((f) => f.date).sort((a, b) => b.localeCompare(a))[0] ?? null;
  return {
    moduleActive: lectura.moduleActive,
    freshness: await sourceFreshness(data, siteId, {
      source: "search_console",
      ultimoDia,
      referencia: addDays(dayInZone(ahora, `gsc:${GSC_TIME_ZONE}`), -GSC_DELAY_DAYS),
      toleranciaDias: TOLERANCIA.searchConsole,
    }),
    from: rango.from,
    to: rango.to,
    totales: { clics: clicsTotales, impresiones: impresionesTotales, ctr: impresionesTotales > 0 ? redondear(clicsTotales / impresionesTotales, 4) : 0 },
    consultas: todasLasConsultas.slice(0, ADVISOR_CONSULTAS_LIMITE),
    casiLoTengo: todasLasConsultas
      .filter((c) => c.posicion !== null && c.posicion >= CASI_LO_TENGO_POSICIONES.desde && c.posicion <= CASI_LO_TENGO_POSICIONES.hasta && c.impresiones > 0)
      .slice(0, ADVISOR_CASI_LO_TENGO_LIMITE),
    paginas: porImpresiones(paginas).slice(0, ADVISOR_PAGINAS_LIMITE),
  };
}

/** Sitemaps de Search Console (última lectura) y cuántas URLs de problemas están indexadas o no. */
export async function indexingView(data: WorkspaceData, siteId: string, ahora: Date) {
  const to = hoyMadrid(ahora);
  const desde = addDays(to, -30);
  const [mapas, inspeccion] = await Promise.all([
    data.metrics.query({ siteId, module: "seo", source: SITEMAPS_SOURCE, from: desde, to }),
    data.metrics.query({ siteId, module: "seo", source: INSPECTION_SOURCE, metric: "indexada", from: desde, to }),
  ]);
  const ultimo = [...mapas.rows].sort((a, b) => b.date.localeCompare(a.date))[0]?.date;
  const sitemaps = new Map<string, Record<string, number>>();
  for (const f of mapas.rows) {
    if (f.date !== ultimo) continue;
    const m = sitemaps.get(f.dimensionValue) ?? {};
    m[f.metric] = f.value;
    sitemaps.set(f.dimensionValue, m);
  }
  const ultimaInspeccion = new Map<string, { date: string; indexed: boolean }>();
  for (const f of [...inspeccion.rows].sort((a, b) => a.date.localeCompare(b.date))) ultimaInspeccion.set(f.dimensionValue, { date: f.date, indexed: f.value === 1 });
  return {
    sitemapsDate: ultimo ?? null,
    sitemaps: [...sitemaps].map(([path, m]) => ({ metrics: m, ...externo({ path }) })),
    inspections: [...ultimaInspeccion].map(([url, v]) => ({ ...v, ...externo({ url }) })),
  };
}

export interface SeoSummary {
  issues: Record<SeoIssueSeverity, number>;
  activeKeywords: number;
  rankedKeywords: number;
  averagePosition: number | null;
  rankDate: string | null;
  freshness: { cwv: Freshness; positions: Freshness; searchConsole: Freshness };
  lastAudit: ReturnType<typeof serializeAudit> | null;
  activeAudit: ReturnType<typeof serializeAudit> | null;
  cwv: CwvPoint[];
  searchConsole: { clicks: number; impressions: number; from: string; to: string };
  auditMode: string;
}

/** Resumen de una web: problemas abiertos, posiciones, última auditoría, Core Web Vitals y Search Console a 28 días. */
export async function seoSummary(
  data: WorkspaceData,
  siteId: string,
  ahora: Date = new Date(),
  /** Qué falta para poder leer cada fuente: sin ello no se dice «desfasado», se dice «sin configurar». */
  requisitos: { dataforseo?: boolean; googlePublicKey?: boolean } = {},
): Promise<SeoSummary> {
  const rango = gscRange({}, ahora);
  const rangoRanks = seoRange({}, ahora);
  const [issues, keywords, audits, activa, cwv, gsc, ajustes, ranks] = await Promise.all([
    data.seoIssues.openCounts(siteId),
    data.seo.listKeywords(siteId),
    data.seo.listAudits(siteId, 1),
    data.seo.activeAudit(siteId),
    latestCwv(data, siteId, ahora),
    searchConsoleView(data, siteId, rango, ahora),
    data.seo.getSiteSetting(siteId),
    data.seoRanks.list(siteId, addDays(rangoRanks.to, -7), rangoRanks.to, 2000),
  ]);
  const activas = new Set(keywords.filter((k) => k.active).map((k) => k.id));
  const rankDate = ranks.find((r) => activas.has(r.keywordId))?.date ?? null;
  const delDia = ranks.filter((r) => r.date === rankDate && activas.has(r.keywordId));
  const conPosicion = delDia.filter((r) => r.position !== null);
  return {
    issues: Object.fromEntries(SEO_ISSUE_SEVERITIES.map((g) => [g, issues[g] ?? 0])) as Record<SeoIssueSeverity, number>,
    activeKeywords: activas.size,
    rankedKeywords: conPosicion.length,
    averagePosition: conPosicion.length > 0 ? Math.round((conPosicion.reduce((t, r) => t + (r.position ?? 0), 0) / conPosicion.length) * 10) / 10 : null,
    rankDate,
    freshness: {
      cwv: requisitos.googlePublicKey === false ? { estado: "sin_configurar", ultimoDia: null, ultimoError: null } : await cwvFreshness(data, siteId, cwv, ahora),
      positions: requisitos.dataforseo === false ? { estado: "sin_configurar", ultimoDia: null, ultimoError: null } : await ranksFreshness(data, siteId, rankDate, ahora),
      searchConsole: gsc.freshness,
    },
    lastAudit: audits[0] ? serializeAudit(audits[0]) : null,
    activeAudit: activa ? serializeAudit(activa) : null,
    cwv,
    searchConsole: { ...gsc.totals, ...rango },
    auditMode: ajustes.auditMode,
  };
}
