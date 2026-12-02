import { z } from "zod";
import { externalRefsSchema } from "../../shared/site-schema";
import { ConnectorInactiveError } from "../connectors/connector";
import { listCrmdevClients, listCrmdevProjects } from "../connectors/crmdev/account";
import { CrmdevError } from "../connectors/crmdev/client";
import { ApiError } from "../http/api-error";
import { parse, readJsonBody, requireSite, serializeSite } from "./route-kit";
import type { ApiRoute } from "./routes";

const refsBodySchema = z.strictObject({ externalRefs: externalRefsSchema });

/** Traduce un fallo de CRMDev a un error de API accionable, sin detalle técnico ni claves. */
export function crmdevApiError(error: unknown): unknown {
  if (error instanceof ConnectorInactiveError) {
    return new ApiError(409, "crmdev_inactivo", "CRMDev no está conectado o está apagado en este espacio. Configúralo en la sección de conexiones.");
  }
  if (error instanceof CrmdevError) {
    if (error.code === "clave_invalida") return new ApiError(502, "crmdev_clave_invalida", "CRMDev rechazó la clave. Vuelve a pegarla en la conexión de CRMDev.", { logged: true });
    return new ApiError(502, "crmdev_no_disponible", "CRMDev no responde o devolvió una respuesta no válida. Inténtalo de nuevo más tarde.", { logged: true });
  }
  return error;
}

async function leer<T>(op: () => Promise<T>) {
  try {
    return { status: 200, body: await op() };
  } catch (error) {
    throw crmdevApiError(error);
  }
}

export const CRMDEV_ROUTES: readonly ApiRoute[] = [
  {
    method: "PUT",
    path: "/sites/:id/external-refs",
    scope: "escritura:nucleo",
    summary: "Sustituye las referencias externas de una web (máximo 20; (fuente, id) único por espacio).",
    handler: async (c) => {
      const web = await requireSite(c.params.id, (id) => c.data.sites.get(id));
      const { externalRefs } = parse(refsBodySchema, await readJsonBody(c));
      const actualizada = await c.data.sites.setExternalRefs(web.id, externalRefs);
      return { status: 200, body: { data: serializeSite(actualizada) } };
    },
  },
  {
    method: "GET",
    path: "/crmdev/clientes",
    scope: "lectura",
    summary: "Clientes de CRMDev (solo id y nombre) leídos con la cuenta del espacio.",
    handler: (c) =>
      leer(async () => {
        const r = await listCrmdevClients(c.crmdev, c.grant.workspaceId);
        return { data: r.items, mayHaveMore: r.posiblesMas };
      }),
  },
  {
    method: "GET",
    path: "/crmdev/proyectos",
    scope: "lectura",
    summary: "Proyectos de CRMDev (id, nombre, estado y cliente) leídos con la cuenta del espacio.",
    handler: (c) =>
      leer(async () => {
        const r = await listCrmdevProjects(c.crmdev, c.grant.workspaceId);
        return { data: r.items, mayHaveMore: r.posiblesMas };
      }),
  },
];
