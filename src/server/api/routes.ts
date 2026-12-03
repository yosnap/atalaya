import { z } from "zod";
import { cursorParamSchema, limitSchema } from "../../shared/pagination";
import type { AccessRequirement, Scope } from "../../shared/scopes";
import { siteInputSchema } from "../../shared/site-schema";
import pkg from "../../../package.json";
import type { Database } from "../db";
import type { ApiKeyGrant } from "../auth/api-key-auth";
import { MODULES, type WorkspaceData } from "../db";
import type { CrmdevDeps } from "../connectors/crmdev/account";
import { ANALYTICS_ROUTES } from "./routes-analytics";
import { CAMPAIGN_ROUTES, CAMPAIGN_WRITE_ROUTES } from "./routes-campaigns";
import { CRMDEV_ROUTES } from "./routes-crmdev";
import { REPORT_ROUTES } from "./routes-reports";
import { SEO_ROUTES } from "./routes-seo";
import { parse, queryOf, readJsonBody, requireSite, serializeSite } from "./route-kit";
import { serializeMetric } from "./analytics-serializers";

export const API_PREFIX = "/api/v1";

export interface RouteContext {
  request: Request;
  url: URL;
  params: Record<string, string>;
  grant: ApiKeyGrant;
  /** Acceso a los datos del espacio de la clave: la única vía para tocar datos. */
  data: WorkspaceData;
  /** Base de datos con el rol web, para lo que no pasa por `data` (estado de los enlaces de informe). */
  db: Database;
  /** Dependencias del conector de CRMDev (cuenta cifrada del espacio de la clave y transporte). */
  crmdev: CrmdevDeps;
  maxBodyBytes: number;
}

export interface RouteResult {
  status: number;
  body: unknown;
}

/**
 * Una ruta registrada. Es la única fuente de verdad: el despachador solo sirve lo que está aquí,
 * y de este registro salen la matriz de 403 y la prueba de aislamiento entre espacios.
 */
export interface ApiRoute {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Ruta relativa a `/api/v1`, con parámetros `:nombre`. */
  path: string;
  scope: Scope;
  /** Módulo fijo, o `parametro` si lo elige la petición. Sin valor, la ruta no pertenece a ningún módulo. */
  module?: AccessRequirement["module"];
  summary: string;
  handler: (contexto: RouteContext) => Promise<RouteResult>;
}

/** Identificador estable de una ruta: método y ruta completa. */
export const routeId = (ruta: Pick<ApiRoute, "method" | "path">): string => `${ruta.method} ${API_PREFIX}${ruta.path}`;

const listQuerySchema = z.object({ limit: limitSchema, cursor: cursorParamSchema });

const fechaDia = z.iso.date({ error: "Debe ser una fecha AAAA-MM-DD" });
const metricsQuerySchema = z
  .object({
    module: z.enum(MODULES, { error: `Indica el módulo con ?module=: ${MODULES.join(", ")}` }),
    from: fechaDia.optional(),
    to: fechaDia.optional(),
    metric: z.string().min(1).max(128).optional(),
    source: z.string().min(1).max(64).optional(),
    limit: limitSchema,
    cursor: cursorParamSchema,
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { path: ["from"], message: "«from» no puede ser posterior a «to»" });

export const API_ROUTES: readonly ApiRoute[] = [
  {
    method: "GET",
    path: "/health",
    scope: "lectura",
    summary: "Versión de Atalaya y alcances de la clave.",
    handler: async (c) => ({ status: 200, body: { status: "ok", version: pkg.version, scopes: c.grant.scopes } }),
  },
  {
    method: "GET",
    path: "/sites",
    scope: "lectura",
    summary: "Lista paginada de las webs del espacio.",
    handler: async (c) => {
      const consulta = parse(listQuerySchema, queryOf(c.url));
      const pagina = await c.data.sites.listPage({ limit: consulta.limit, cursor: consulta.cursor });
      return { status: 200, body: { data: pagina.items.map(serializeSite), nextCursor: pagina.nextCursor } };
    },
  },
  {
    method: "POST",
    path: "/sites",
    scope: "escritura:nucleo",
    summary: "Crea una web en el espacio.",
    handler: async (c) => {
      const entrada = parse(siteInputSchema, await readJsonBody(c));
      const creada = await c.data.sites.create(entrada);
      return { status: 201, body: { data: serializeSite(creada) } };
    },
  },
  {
    method: "GET",
    path: "/sites/:id/metrics",
    scope: "lectura",
    module: "parametro",
    summary: "Métricas diarias paginadas de una web, de un módulo.",
    handler: async (c) => {
      const web = await requireSite(c.params.id, (id) => c.data.sites.get(id));
      const consulta = parse(metricsQuerySchema, queryOf(c.url));
      const lectura = await c.data.metrics.query({ siteId: web.id, ...consulta });
      return {
        status: 200,
        body: {
          data: lectura.rows.map(serializeMetric),
          nextCursor: lectura.nextCursor,
          moduleActive: lectura.moduleActive,
          ...(lectura.moduleActive
            ? {}
            : { warning: `El módulo «${consulta.module}» está apagado para este espacio o esta web: no hay datos que mostrar.` }),
        },
      };
    },
  },
  ...ANALYTICS_ROUTES,
  ...SEO_ROUTES,
  ...CAMPAIGN_ROUTES,
  ...CAMPAIGN_WRITE_ROUTES,
  ...CRMDEV_ROUTES,
  ...REPORT_ROUTES,
];

export type RouteMatch =
  | { kind: "ok"; route: ApiRoute; params: Record<string, string> }
  | { kind: "method-not-allowed"; allowed: string[] }
  | { kind: "not-found" };

function matchPath(patron: string, ruta: string): Record<string, string> | undefined {
  const a = patron.split("/");
  const b = ruta.split("/");
  if (a.length !== b.length) return undefined;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i += 1) {
    const parte = a[i]!;
    if (parte.startsWith(":")) {
      if (!b[i]) return undefined;
      try {
        params[parte.slice(1)] = decodeURIComponent(b[i]!);
      } catch {
        return undefined;
      }
    } else if (parte !== b[i]) {
      return undefined;
    }
  }
  return params;
}

/** Busca la ruta registrada. Lo que no esté en el registro no se sirve. */
export function matchRoute(method: string, pathname: string, rutas: readonly ApiRoute[] = API_ROUTES): RouteMatch {
  if (pathname !== API_PREFIX && !pathname.startsWith(`${API_PREFIX}/`)) return { kind: "not-found" };
  const relativa = pathname.slice(API_PREFIX.length).replace(/\/+$/, "") || "/";
  const otras = new Set<string>();
  for (const route of rutas) {
    const params = matchPath(route.path, relativa);
    if (!params) continue;
    if (route.method === method) return { kind: "ok", route, params };
    otras.add(route.method);
  }
  return otras.size > 0 ? { kind: "method-not-allowed", allowed: [...otras] } : { kind: "not-found" };
}

/** Matriz de acceso derivada del registro: base de las pruebas de 403 y de aislamiento. */
export function accessMatrix(rutas: readonly ApiRoute[] = API_ROUTES): AccessRequirement[] {
  return rutas.map((ruta) => ({
    kind: "ruta",
    id: routeId(ruta),
    scope: ruta.scope,
    ...(ruta.module ? { module: ruta.module } : {}),
  }));
}
