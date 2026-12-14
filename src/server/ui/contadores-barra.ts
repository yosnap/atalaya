import type { ContadoresBarraUi, ContadorBarra, NivelContador } from "../../shared/contadores-barra";
import { SEO_ISSUE_SEVERITIES } from "../../shared/seo";
import { esGestorDeEspacio } from "../../shared/roles";
import type { WorkspaceData } from "../db/workspace-data";

/**
 * Gravedad de un hallazgo de etiquetas (alto, aviso, info) a nivel de insignia. «Aviso» pinta como alta (naranja) y
 * «alto» como crítica: la insignia sube un escalón respecto al color de la pantalla de etiquetas porque cuenta
 * pendientes que requieren atención, no el detalle de cada hallazgo.
 */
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
    // Disponibilidad no tiene interruptor propio: cuelga del módulo SEO, el mismo que gobierna su pantalla.
    const [problemas, incidente, ultimas] = await Promise.all([
      data.seoIssues.openCountsBySite([siteId]),
      data.uptime.openIncident(siteId),
      data.seo.listAudits(siteId, 1),
    ]);
    const porGravedad = problemas.get(siteId);
    if (porGravedad) {
      const presentes = SEO_ISSUE_SEVERITIES.filter((g) => (porGravedad[g] ?? 0) > 0);
      const total = presentes.reduce((n, g) => n + (porGravedad[g] ?? 0), 0);
      if (total > 0) contadores["seo-problemas"] = { total, nivel: maximo(presentes) };
    }
    if (incidente && !incidente.closedAt) contadores.uptime = { total: 1, nivel: "critica" };
    const ultima = ultimas[0];
    if (ultima) {
      rastreo = {
        auditId: ultima.id,
        estado: ultima.status,
        paginas: ultima.pagesCrawled,
        maximo: ultima.maxPages,
        edadSegundos: Math.max(0, Math.round((Date.now() - ultima.requestedAt.getTime()) / 1000)),
      };
    }
  }

  if (modulos.analiticas) {
    const [sinVer, hallazgos] = await Promise.all([data.alerts.events.countUnseenBySite(), data.gtmFindings.openCountsBySeverity(siteId)]);
    const alertas = sinVer.get(siteId) ?? 0;
    if (alertas > 0) contadores.alertas = { total: alertas, nivel: "alta" };
    const totalHallazgos = Object.values(hallazgos).reduce((n, c) => n + (c ?? 0), 0);
    if (totalHallazgos > 0) {
      const niveles = Object.entries(hallazgos).filter(([, c]) => (c ?? 0) > 0).map(([g]) => NIVEL_HALLAZGO[g] ?? "informativa");
      contadores.etiquetas = { total: totalHallazgos, nivel: maximo(niveles) };
    }
  }

  return { contadores, rastreo };
}

/**
 * Contadores de una web ya comprobada contra la sesión. Solo los gestores ven las secciones contadas: un colaborador
 * recibe el resultado vacío sin consultar nada. Cada módulo apagado se salta sin leer.
 */
export async function contadoresDeWeb(data: WorkspaceData, rol: string | null | undefined, siteId: string): Promise<ContadoresBarraUi> {
  if (!esGestorDeEspacio(rol)) return { contadores: {}, rastreo: null };
  const [seo, analiticas] = await Promise.all([data.modules.isActive("seo", siteId), data.modules.isActive("analiticas", siteId)]);
  return leerContadoresBarra(data, siteId, { seo, analiticas });
}
