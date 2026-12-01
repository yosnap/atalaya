import {
  alertsQuerySchema,
  alertsSeenBodySchema,
  annotationsQuerySchema,
  annotationStateBodySchema,
  gtmFindingsQuerySchema,
  goalStateBodySchema,
  includeArchivedQuerySchema,
  MODULE_OFF_WARNING,
  ruleStateBodySchema,
  syncRequestBodySchema,
} from "../../shared/analytics-api-schema";
import { alertRuleInputSchema, annotationInputSchema, goalInputSchema } from "../../shared/alert-schema";
import type { Site } from "../db/repositories/sites";
import { ApiError } from "../http/api-error";
import {
  buildSummary,
  freshnessOf,
  serializeAnnotation,
  serializeConnection,
  serializeEvent,
  serializeFinding,
  serializeGoal,
  serializeKeyPage,
  serializeRule,
  serializeTagCheck,
} from "./analytics-serializers";
import { isUuid, parse, queryOf, readJsonBody, requireSite } from "./route-kit";
import type { ApiRoute, RouteContext } from "./routes";

/** Rutas del módulo de analíticas. Ninguna borra ni escribe fuera de Atalaya: las escrituras son internas. */

const siteOf = (c: RouteContext): Promise<Site> => requireSite(c.params.id, (id) => c.data.sites.get(id));
const isActive = (c: RouteContext, web: Site) => c.data.modules.isActive("analiticas", web.id);

/**
 * Lectura del módulo: con él apagado (en el espacio o en la web) responde vacío con un aviso y no lee nada.
 * `vacio` es lo que se devuelve en `data` en ese caso.
 */
function readRoute(
  path: string,
  summary: string,
  vacio: unknown,
  leer: (c: RouteContext, web: Site) => Promise<{ data: unknown } & Record<string, unknown>>,
): ApiRoute {
  return {
    method: "GET",
    path,
    scope: "lectura",
    module: "analiticas",
    summary,
    handler: async (c) => {
      const web = await siteOf(c);
      if (!(await isActive(c, web))) return { status: 200, body: { data: vacio, moduleActive: false, warning: MODULE_OFF_WARNING } };
      return { status: 200, body: { ...(await leer(c, web)), moduleActive: true } };
    },
  };
}

/** Escritura interna del módulo: con él apagado se rechaza con 409 sin leer el cuerpo. */
function writeRoute(
  method: "POST" | "PUT",
  path: string,
  summary: string,
  status: number,
  escribir: (c: RouteContext, web: Site) => Promise<unknown>,
): ApiRoute {
  return {
    method,
    path,
    scope: "escritura:analiticas",
    module: "analiticas",
    summary,
    handler: async (c) => {
      const web = await siteOf(c);
      if (!(await isActive(c, web))) throw new ApiError(409, "modulo_apagado", MODULE_OFF_WARNING);
      return { status, body: { data: await escribir(c, web) } };
    },
  };
}

/** El cuerpo de una alta lleva `siteId`; si falta se toma de la ruta y si no coincide se rechaza. */
function withSite(cuerpo: unknown, web: Site): Record<string, unknown> {
  if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo)) {
    throw new ApiError(400, "entrada_invalida", "Hay campos con valores no válidos. Revisa el detalle por campo.", {
      fields: { _: ["El cuerpo debe ser un objeto JSON."] },
    });
  }
  const dado = (cuerpo as Record<string, unknown>).siteId;
  if (dado !== undefined && dado !== web.id) {
    throw new ApiError(400, "entrada_invalida", "Hay campos con valores no válidos. Revisa el detalle por campo.", {
      fields: { siteId: ["No coincide con la web de la ruta."] },
    });
  }
  return { ...cuerpo, siteId: web.id };
}

/** Comprueba que el elemento de la ruta es de esa web: el repositorio solo filtra por espacio. */
async function requireOwned(c: RouteContext, param: string, elementos: Promise<{ id: string }[]>): Promise<string> {
  const id = c.params[param];
  const noExiste = () => new ApiError(404, "no_encontrado", "El elemento no existe en esta web.");
  if (!isUuid(id)) throw noExiste();
  if (!(await elementos).some((e) => e.id === id)) throw noExiste();
  return id;
}

export const ANALYTICS_ROUTES: readonly ApiRoute[] = [
  readRoute("/sites/:id/analytics/summary", "Resumen de una web: frescura, alertas, hallazgos de GTM y etiquetas.", null, async (c, web) => ({
    data: await buildSummary(c.data, web.id),
  })),
  readRoute("/sites/:id/freshness", "Frescura de cada fuente conectada de una web.", {}, async (c, web) => ({
    data: await freshnessOf(c.data, web.id),
  })),
  {
    method: "GET",
    path: "/sites/:id/connections",
    scope: "lectura",
    summary: "Conexiones de una web con columnas públicas: nunca credenciales.",
    handler: async (c) => {
      const web = await siteOf(c);
      return { status: 200, body: { data: (await c.data.connections.list(web.id)).map(serializeConnection) } };
    },
  },
  readRoute("/sites/:id/gtm/findings", "Hallazgos de la auditoría de GTM (por defecto, los abiertos).", [], async (c, web) => {
    const consulta = parse(gtmFindingsQuerySchema, queryOf(c.url));
    return { data: (await c.data.gtmFindings.list(web.id, { includeResolved: consulta.resolved })).map(serializeFinding) };
  }),
  readRoute("/sites/:id/tag-checks", "Última comprobación de etiquetas por página y páginas clave.", { checks: [], keyPages: [] }, async (c, web) => {
    const [comprobaciones, paginas] = await Promise.all([c.data.tagChecks.latest(web.id), c.data.siteKeyPages.list(web.id)]);
    return { data: { checks: comprobaciones.map(serializeTagCheck), keyPages: paginas.map(serializeKeyPage) } };
  }),

  readRoute("/sites/:id/goals", "Objetivos de una web.", [], async (c, web) => {
    const consulta = parse(includeArchivedQuerySchema, queryOf(c.url));
    return { data: (await c.data.alerts.goals.list(web.id, { includeArchived: consulta.archived })).map(serializeGoal) };
  }),
  writeRoute("POST", "/sites/:id/goals", "Crea un objetivo (y su regla de meta).", 201, async (c, web) => {
    const entrada = parse(goalInputSchema, withSite(await readJsonBody(c), web));
    return serializeGoal(await c.data.alerts.goals.create(entrada));
  }),
  writeRoute("PUT", "/sites/:id/goals/:goalId", "Archiva o reactiva un objetivo.", 200, async (c, web) => {
    const id = await requireOwned(c, "goalId", c.data.alerts.goals.list(web.id, { includeArchived: true }));
    const { state } = parse(goalStateBodySchema, await readJsonBody(c));
    return serializeGoal(await c.data.alerts.goals.setState(id, state));
  }),

  readRoute("/sites/:id/alert-rules", "Reglas de alerta de una web.", [], async (c, web) => {
    const consulta = parse(includeArchivedQuerySchema, queryOf(c.url));
    return { data: (await c.data.alerts.rules.list(web.id, { includeArchived: consulta.archived })).map(serializeRule) };
  }),
  writeRoute("POST", "/sites/:id/alert-rules", "Crea una regla de umbral o de variación.", 201, async (c, web) => {
    const entrada = parse(alertRuleInputSchema, withSite(await readJsonBody(c), web));
    return serializeRule(await c.data.alerts.rules.create(entrada));
  }),
  writeRoute("PUT", "/sites/:id/alert-rules/:ruleId", "Pausa, reactiva o archiva una regla (una incorporada no se archiva).", 200, async (c, web) => {
    const id = await requireOwned(c, "ruleId", c.data.alerts.rules.list(web.id, { includeArchived: true }));
    const { state } = parse(ruleStateBodySchema, await readJsonBody(c));
    return serializeRule(await c.data.alerts.rules.setState(id, state));
  }),

  readRoute("/sites/:id/annotations", "Anotaciones de una web.", [], async (c, web) => {
    const consulta = parse(annotationsQuerySchema, queryOf(c.url));
    const anotaciones = await c.data.alerts.annotations.list(web.id, { includeArchived: consulta.archived, from: consulta.from, to: consulta.to });
    return { data: anotaciones.map(serializeAnnotation) };
  }),
  writeRoute("POST", "/sites/:id/annotations", "Crea una anotación en un día.", 201, async (c, web) => {
    const entrada = parse(annotationInputSchema, withSite(await readJsonBody(c), web));
    return serializeAnnotation(await c.data.alerts.annotations.create(entrada));
  }),
  writeRoute("PUT", "/sites/:id/annotations/:annotationId", "Archiva una anotación.", 200, async (c, web) => {
    const id = await requireOwned(c, "annotationId", c.data.alerts.annotations.list(web.id, { includeArchived: true }));
    parse(annotationStateBodySchema, await readJsonBody(c));
    return serializeAnnotation(await c.data.alerts.annotations.archive(id));
  }),

  readRoute("/sites/:id/alerts", "Eventos de alerta de una web, los más recientes primero.", [], async (c, web) => {
    const consulta = parse(alertsQuerySchema, queryOf(c.url));
    const eventos = await c.data.alerts.events.list(web.id, { state: consulta.state, unseenOnly: consulta.unseen, limit: consulta.limit });
    return { data: eventos.map(serializeEvent) };
  }),
  writeRoute("POST", "/sites/:id/alerts/seen", "Marca eventos de alerta como vistos.", 200, async (c, web) => {
    const { ids } = parse(alertsSeenBodySchema, await readJsonBody(c));
    return { marked: await c.data.alerts.events.markSeen(web.id, ids) };
  }),

  writeRoute("POST", "/sites/:id/sync-requests", "Pide una lectura ahora o un relleno de histórico; la atiende el trabajador.", 202, async (c, web) => {
    const entrada = parse(syncRequestBodySchema, await readJsonBody(c));
    const solicitud = await c.data.syncRequests.create({ siteId: web.id, source: entrada.source, kind: entrada.kind, range: entrada.range });
    return {
      id: solicitud.id,
      source: solicitud.source,
      kind: solicitud.kind,
      rangeFrom: solicitud.rangeFrom,
      rangeTo: solicitud.rangeTo,
      requestedAt: solicitud.requestedAt.toISOString(),
    };
  }),
];
