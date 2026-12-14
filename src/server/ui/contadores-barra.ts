import type { ContadoresBarraUi, ContadorBarra, NivelContador } from "../../shared/contadores-barra";
import { SEO_ISSUE_SEVERITIES } from "../../shared/seo";
import type { WorkspaceData } from "../db/workspace-data";

const ESTADOS_VIVOS = new Set(["solicitada", "rastreando", "procesando"]);

const NIVEL_HALLAZGO: Record<string, NivelContador> = { alto: "critica", aviso: "alta", info: "informativa" };
const ORDEN: NivelContador[] = ["critica", "alta", "media", "baja", "informativa"];

/** Dentro de una lista, el nivel más grave. */
function maximo(niveles: NivelContador[]): NivelContador {
  return niveles.reduce<NivelContador>((peor, n) => (ORDEN.indexOf(n) < ORDEN.indexOf(peor) ? n : peor), "informativa");
}

/**
 * Todos los contadores de la barra de una web con consultas agregadas (una por tipo, nunca una por fila ni por
 * enlace). Todo se lee a través del acceso del espacio: una web de otro espacio no devuelve nada. Un módulo apagado no se lee.
 */
export async function leerContadoresBarra(
  data: WorkspaceData,
  siteId: string,
  modulos: { seo: boolean; analiticas: boolean },
): Promise<ContadoresBarraUi> {
  const contadores: Record<string, ContadorBarra> = {};
  let rastreo: ContadoresBarraUi["rastreo"] = null;

  if (modulos.seo) {
    const [problemas, incidente, activa] = await Promise.all([
      data.seoIssues.openCountsBySite([siteId]),
      data.uptime.openIncident(siteId),
      data.seo.activeAudit(siteId),
    ]);
    const porGravedad = problemas.get(siteId);
    if (porGravedad) {
      const presentes = SEO_ISSUE_SEVERITIES.filter((g) => (porGravedad[g] ?? 0) > 0);
      const total = presentes.reduce((n, g) => n + (porGravedad[g] ?? 0), 0);
      if (total > 0) contadores["seo-problemas"] = { total, nivel: maximo(presentes) };
    }
    if (incidente && !incidente.closedAt) contadores.uptime = { total: 1, nivel: "critica" };
    if (activa && ESTADOS_VIVOS.has(activa.status)) {
      rastreo = { auditId: activa.id, estado: activa.status, paginas: activa.pagesCrawled, maximo: activa.maxPages };
    }
  }

  if (modulos.analiticas) {
    const [sinVer, hallazgos] = await Promise.all([data.alerts.events.countUnseenBySite(), data.gtmFindings.list(siteId)]);
    const alertas = sinVer.get(siteId) ?? 0;
    if (alertas > 0) contadores.alertas = { total: alertas, nivel: "alta" };
    if (hallazgos.length > 0) contadores.etiquetas = { total: hallazgos.length, nivel: maximo(hallazgos.map((h) => NIVEL_HALLAZGO[h.severity] ?? "informativa")) };
  }

  return { contadores, rastreo };
}
