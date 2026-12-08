import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { issueApiKey, listApiKeys, revokeApiKey } from "../auth/api-keys";
import type { ApiKeySummary } from "../db";
import { esGestorDeEspacio } from "../../shared/roles";
import { siteInputSchema } from "../../shared/site-schema";
import { finDeDia } from "../../shared/caducidad";
import { scopeListSchema } from "../../shared/scopes";
import type { ClaveEmitidaUi, ClaveUi, EspacioUi, WebUi } from "../../shared/ui-contract";
import { getSitesFreshness } from "../sync/freshness";
import { vinculoDe } from "../connectors/crmdev/link";
import { estadoDeWeb } from "./ficha-functions";
import { runUi } from "./run-ui";
import { requireSesionConAlcance, requireSesionDePanel } from "./session";
import { WebPermissionError } from "./ui-errors";

const aIso = (fecha: Date | null): string | null => (fecha ? fecha.toISOString() : null);

function aClaveUi(clave: ApiKeySummary): ClaveUi {
  return {
    id: clave.id,
    name: clave.name,
    prefix: clave.prefix,
    scopes: clave.scopes,
    createdAt: clave.createdAt.toISOString(),
    expiresAt: aIso(clave.expiresAt),
    revokedAt: aIso(clave.revokedAt),
  };
}

/** Nombre del espacio y de la persona para la barra del panel; `esGestor` acota la barra y las secciones de gestión. */
export const getEspacio = createServerFn({ method: "GET" }).handler(() =>
  runUi<EspacioUi>("espacio.leer", {}, async () => {
    const sesion = await requireSesionDePanel();
    return { workspaceId: sesion.workspaceId, workspaceName: sesion.workspaceName, userName: sesion.userName, esGestor: esGestorDeEspacio(sesion.role) };
  }),
);

/** Webs del espacio con sus módulos activos y la última lectura, de la más reciente a la más antigua por cambio. */
export const listWebs = createServerFn({ method: "GET" }).handler(() =>
  runUi<WebUi[]>("webs.listar", {}, async () => {
    const sesion = await requireSesionConAlcance();
    const { data } = sesion;
    const ahora = new Date();
    const [todas, modulos, lecturas] = await Promise.all([data.sites.list(), data.modules.listActiveBySite(), data.metrics.lastLoadedBySite()]);
    // Un colaborador solo ve sus webs: el alcance se aplica en el servidor, no en la vista.
    const webs = sesion.permisosPorWeb ? todas.filter((w) => sesion.permisosPorWeb!.has(w.id)) : todas;
    // La frescura de todas las webs va en dos consultas, no en dos por web: crece sin coste con el número de webs.
    const [frescura, sinVerPorWeb] = await Promise.all([
      getSitesFreshness(data, webs.map((w) => w.id), ahora),
      data.alerts.events.countUnseenBySite(),
    ]);
    return webs
      .map((web) => {
        const fuentes = frescura.get(web.id) ?? {};
        // GTM no escribe métricas y no cuenta para el estado de la web.
        const estados = Object.entries(fuentes)
          .filter(([source]) => source !== "gtm")
          .map(([, dato]) => dato.estado);
        return {
          estado: estadoDeWeb(estados),
          alertasSinVer: sinVerPorWeb.get(web.id) ?? 0,
          id: web.id,
          name: web.name,
          domain: web.domain,
          createdAt: web.createdAt.toISOString(),
          updatedAt: web.updatedAt.toISOString(),
          lastReadAt: aIso(lecturas.get(web.id) ?? null),
          modules: modulos.get(web.id) ?? [],
          crmdev: (() => {
            const vinculo = vinculoDe(web.externalRefs);
            return vinculo ? { logo: vinculo.logo, clientName: vinculo.clientName, projectName: vinculo.projectName } : null;
          })(),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }),
);

const entradaWeb = z.object({ name: z.string(), domain: z.string() });

/** Alta de una web con el mismo esquema que valida el formulario. */
export const createWeb = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaWeb.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<{ id: string; domain: string }>("webs.crear", { dominio: entrada.domain }, async () => {
      const sesion = await requireSesionDePanel();
      if (!esGestorDeEspacio(sesion.role)) throw new WebPermissionError();
      const { data } = sesion;
      const web = await data.sites.create(siteInputSchema.parse({ name: entrada.name, domain: entrada.domain }));
      return { id: web.id, domain: web.domain };
    }),
  );

const entradaEdicionWeb = z.object({ siteId: z.uuid(), name: z.string(), domain: z.string() });

/** Edición del nombre y el dominio de una web: solo gestores, con el mismo esquema y la misma normalización que el alta. */
export const updateWeb = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaEdicionWeb.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<{ id: string; name: string; domain: string }>("webs.editar", { siteId: entrada.siteId, dominio: entrada.domain }, async () => {
      const sesion = await requireSesionDePanel();
      if (!esGestorDeEspacio(sesion.role)) throw new WebPermissionError();
      const web = await sesion.data.sites.update(entrada.siteId, { name: entrada.name, domain: entrada.domain });
      return { id: web.id, name: web.name, domain: web.domain };
    }),
  );

export const listClaves = createServerFn({ method: "GET" }).handler(() =>
  runUi<ClaveUi[]>("claves.listar", {}, async () => {
    const sesion = await requireSesionDePanel();
    return (await listApiKeys(sesion.data, sesion.userId)).map(aClaveUi);
  }),
);

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

const entradaClave = z.object({
  name: z.string(),
  scopes: z.array(z.string()),
  expiresOn: z.string().nullable().optional(),
});

/** Fin del día elegido en hora de Madrid (23:59:59.999), guardado en UTC; la fecha debe ser posterior a hoy. */
function caducidadDeFecha(fecha: string | null | undefined): Date | null {
  if (fecha === null || fecha === undefined || fecha === "") return null;
  if (!FECHA.test(fecha) || Number.isNaN(Date.parse(`${fecha}T00:00:00Z`))) {
    throw new z.ZodError([{ code: "custom", path: ["expiresOn"], message: "Escribe la fecha con el formato AAAA-MM-DD.", input: fecha }]);
  }
  const limite = finDeDia(fecha);
  if (limite.getTime() <= Date.now()) {
    throw new z.ZodError([{ code: "custom", path: ["expiresOn"], message: "La caducidad debe ser una fecha posterior a hoy.", input: fecha }]);
  }
  return limite;
}

/** Emite una clave. La clave completa solo vuelve en esta respuesta; no se registra ni se guarda. */
export const createClave = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaClave.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<ClaveEmitidaUi>("claves.emitir", { alcances: entrada.scopes }, async () => {
      const sesion = await requireSesionDePanel();
      const scopes = scopeListSchema.parse(entrada.scopes);
      const emitida = await issueApiKey(sesion.data, sesion.userId, {
        name: entrada.name,
        scopes,
        expiresAt: caducidadDeFecha(entrada.expiresOn),
      });
      return { ...aClaveUi(emitida), key: emitida.key };
    }),
  );

export const revokeClave = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => z.object({ id: z.string().min(1) }).parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<{ id: string }>("claves.revocar", { claveId: entrada.id }, async () => {
      const sesion = await requireSesionDePanel();
      await revokeApiKey(sesion.data, sesion.userId, entrada.id);
      return { id: entrada.id };
    }),
  );
