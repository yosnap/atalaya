import type { ConnectionSource } from "@/shared/connection-sources";
import { moduleOfSource } from "@/shared/modules";
import { esGestorDeEspacio } from "@/shared/roles";
import { SEO_ISSUE_SEVERITIES, type SeoIssueSeverity } from "@/shared/seo";
import type { EstadoFuenteUi, InicioUi, ModuloWeb, WebInicioUi } from "@/shared/ui-contract";
import type { WorkspaceData } from "../db";
import { getSitesFreshness, type Freshness } from "../sync/freshness";
import { estadoDeWeb } from "./ficha-functions";

/** Cuántas filas enseña la portada: cambios recientes y webs en la tabla. */
export const CAMBIOS_INICIO = 8;
export const WEBS_INICIO = 5;

const PESO_FRESCURA: Record<string, number> = { al_dia: 0, sin_datos: 1, desfasado: 2, error: 3, desconectada: 4 };

/**
 * Frescura agregada por plataforma: con qué estado se queda cada una y en cuántas webs. Un módulo apagado
 * no lee ni muestra (capa 2 punto 5), así que sus fuentes no cuentan.
 */
export function agregarFuentes(frescura: Map<string, Record<string, Freshness>>, vigentes: Set<string>): InicioUi["fuentes"] {
  const porFuente = new Map<string, Map<string, number>>();
  for (const fuentes of frescura.values()) {
    for (const [source, dato] of Object.entries(fuentes)) {
      const modulo = moduleOfSource(source as ConnectionSource);
      if (modulo && !vigentes.has(modulo)) continue;
      const estados = porFuente.get(source) ?? new Map<string, number>();
      estados.set(dato.estado, (estados.get(dato.estado) ?? 0) + 1);
      porFuente.set(source, estados);
    }
  }
  return [...porFuente.entries()]
    .map(([plataforma, estados]) => {
      const orden = [...estados.entries()].sort((a, b) => (PESO_FRESCURA[b[0]] ?? 0) - (PESO_FRESCURA[a[0]] ?? 0));
      const peor = orden[0];
      return {
        plataforma: plataforma as ConnectionSource,
        estado: (peor?.[0] ?? "sin_datos") as EstadoFuenteUi,
        webs: peor?.[1] ?? 0,
      };
    })
    .sort((a, b) => (PESO_FRESCURA[b.estado] ?? 0) - (PESO_FRESCURA[a.estado] ?? 0) || a.plataforma.localeCompare(b.plataforma));
}

/** Cuántas webs tienen cada módulo encendido (el interruptor del espacio ya viene aplicado). */
function contarModulos(webs: WebBase[], modulosPorWeb: Map<string, string[]>): Record<ModuloWeb, number> {
  const cuentas = { seo: 0, analiticas: 0, campanas: 0 } as Record<ModuloWeb, number>;
  for (const web of webs) {
    for (const modulo of modulosPorWeb.get(web.id) ?? []) {
      if (modulo === "seo" || modulo === "analiticas" || modulo === "campanas") cuentas[modulo] += 1;
    }
  }
  return cuentas;
}

/** Web con fila de la portada: estado, módulos, última lectura y alertas sin ver. */
interface WebBase {
  id: string;
  name: string;
  domain: string;
  updatedAt?: Date;
}

interface EntradaInicio {
  rol: string;
  webs: WebBase[];
  modulosPorWeb: Map<string, string[]>;
  modulosEspacio: Set<string>;
  sinVerPorWeb: Map<string, number>;
  frescura: Map<string, Record<string, Freshness>>;
  seo: Map<string, Record<SeoIssueSeverity, number>>;
  cambios: Array<{ id: string; siteId: string; siteName: string; source: string | null; code: string; createdAt: Date }>;
  informes: Array<{ siteId: string; name: string; active: boolean; nextSendAt: Date | null }>;
  lecturas: Map<string, Date>;
}

/** Construye lo que ve la portada a partir de lo ya leído. Es puro: se prueba sin base de datos ni sesión. */
export function construirInicio(entrada: EntradaInicio): InicioUi {
  const { webs, modulosPorWeb, modulosEspacio, sinVerPorWeb, frescura, seo, cambios, informes, lecturas } = entrada;

  const porGravedad = Object.fromEntries(SEO_ISSUE_SEVERITIES.map((g) => [g, 0])) as Record<SeoIssueSeverity, number>;
  let websConProblemas = 0;
  for (const cuentas of seo.values()) {
    const total = SEO_ISSUE_SEVERITIES.reduce((n, g) => n + cuentas[g], 0);
    if (total === 0) continue;
    websConProblemas += 1;
    for (const g of SEO_ISSUE_SEVERITIES) porGravedad[g] += cuentas[g];
  }

  const filas: WebInicioUi[] = webs.map((web) => {
    const fuentes = frescura.get(web.id) ?? {};
    // GTM no escribe métricas y no cuenta para el estado de la web.
    const estados = Object.entries(fuentes)
      .filter(([source]) => source !== "gtm")
      .map(([, dato]) => dato.estado);
    return {
      id: web.id,
      name: web.name,
      domain: web.domain,
      estado: estadoDeWeb(estados),
      modules: (modulosPorWeb.get(web.id) ?? []) as WebInicioUi["modules"],
      lastReadAt: (lecturas.get(web.id) ?? null)?.toISOString() ?? null,
      updatedAt: (web.updatedAt ?? new Date(0)).toISOString(),
      alertasSinVer: sinVerPorWeb.get(web.id) ?? 0,
    };
  });

  const proximo = informes
    .filter((r) => r.active && r.nextSendAt)
    .sort((a, b) => a.nextSendAt!.getTime() - b.nextSendAt!.getTime())[0];
  const nombreWeb = new Map(webs.map((w) => [w.id, w.name]));

  return {
    webs: {
      total: webs.length,
      conDatos: filas.filter((w) => w.estado !== "sin_fuentes").length,
      sinFuentes: filas.filter((w) => w.estado === "sin_fuentes").length,
    },
    sinVer: [...sinVerPorWeb.values()].reduce((n, v) => n + v, 0),
    fuentes: agregarFuentes(frescura, modulosEspacio),
    seo: {
      total: porGravedad.critica + porGravedad.alta + porGravedad.media + porGravedad.baja,
      porGravedad,
      websConProblemas,
    },
    cambios: cambios.map((c) => ({
      id: c.id,
      siteId: c.siteId,
      web: c.siteName,
      source: (c.source ?? "ga4") as ConnectionSource,
      code: c.code,
      cuando: c.createdAt.toISOString(),
    })),
    // La tabla de la portada enseña las webs con el último cambio más reciente (una web recién dada de alta sale arriba).
    websRecientes: [...filas].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, WEBS_INICIO),
    modulos: contarModulos(webs, modulosPorWeb),
    proximoEnvio: proximo
      ? { web: nombreWeb.get(proximo.siteId) ?? "", informe: proximo.name, cuando: proximo.nextSendAt!.toISOString() }
      : null,
    puedeGestionar: esGestorDeEspacio(entrada.rol),
  };
}

/**
 * Lee y agrega la portada. El número de consultas es fijo (dos tandas en paralelo) y no depende de cuántas
 * webs haya: la frescura va batcheada y el SEO se agrupa por web en una sola consulta.
 */
export async function leerInicio(data: WorkspaceData, rol: string, ahora = new Date()): Promise<InicioUi> {
  const [webs, modulosPorWeb, modulosEspacio, sinVerPorWeb] = await Promise.all([
    data.sites.list(),
    data.modules.listActiveBySite(),
    data.modules.listEnabledForWorkspace(),
    data.alerts.events.countUnseenBySite(),
  ]);
  const siteIds = webs.map((w) => w.id);
  const [frescura, seo, cambios, informes, lecturas] = await Promise.all([
    getSitesFreshness(data, siteIds, ahora),
    // Solo las webs con el módulo SEO encendido aportan problemas.
    data.seoIssues.openCountsBySite(siteIds.filter((id) => (modulosPorWeb.get(id) ?? []).includes("seo"))),
    data.alerts.events.listRecentByWorkspace(CAMBIOS_INICIO),
    data.reports.listAll(),
    data.metrics.lastLoadedBySite(),
  ]);

  return construirInicio({ rol, webs, modulosPorWeb, modulosEspacio, sinVerPorWeb, frescura, seo, cambios, informes, lecturas });
}