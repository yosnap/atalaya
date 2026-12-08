import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { crmdevAccountInputSchema } from "../../shared/crmdev-schema";
import { esGestorDeEspacio } from "../../shared/roles";
import type { CrmdevEstadoUi, CrmdevListadoUi, CrmdevProyectoVinculadoUi, CrmdevVinculoUi } from "../../shared/ui-contract";
import { getCrmdevState, getCrmdevVersion, listCrmdevAll, saveCrmdevAccount, setCrmdevEnabled } from "../connectors/crmdev/account";
import { linkCrmdevProject, unlinkCrmdevProject, vinculoDe } from "../connectors/crmdev/link";
import { crmdevListCache } from "../connectors/crmdev/list-cache";
import { getCrmdevDeps } from "../connectors/crmdev/runtime";
import { runUi } from "./run-ui";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { ConexionPermissionError } from "./ui-errors";

const entradaWeb = z.object({ siteId: z.uuid() });
const entradaVinculo = entradaWeb.extend({ projectId: z.string().trim().min(1, "Elige un proyecto de la lista.").max(128) });
const entradaApagado = z.object({ enabled: z.boolean() });

async function gestorDeEspacio() {
  const sesion = await requireSesionConAlcance();
  if (!esGestorDeEspacio(sesion.role)) throw new ConexionPermissionError();
  return sesion;
}

const aEstadoUi = (e: Awaited<ReturnType<typeof getCrmdevState>>, puedeGestionar: boolean): CrmdevEstadoUi => ({
  configurada: e.configurada,
  url: e.url,
  enabled: e.enabled,
  status: e.status,
  puedeGestionar,
});

/** Estado de la cuenta de CRMDev del espacio. La clave nunca sale del servidor. */
export const getCrmdevEstado = createServerFn({ method: "GET" }).handler(() =>
  runUi<CrmdevEstadoUi>("crmdev.estado", {}, async () => {
    const sesion = await requireSesionConAlcance();
    return aEstadoUi(await getCrmdevState(await getCrmdevDeps(), sesion.workspaceId), esGestorDeEspacio(sesion.role));
  }),
);

/** Guarda la dirección y la clave tras comprobar que CRMDev las acepta. Cambiar la dirección exige pegar la clave de nuevo. */
export const guardarCrmdev = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    // La clave no entra en el contexto del registro: solo la dirección.
    runUi<CrmdevEstadoUi>("crmdev.guardar", {}, async () => {
      // Primero la sesión y el rol: un usuario sin permiso no recibe pistas del formato esperado.
      const sesion = await gestorDeEspacio();
      const entrada = crmdevAccountInputSchema.parse(data);
      const estado = await saveCrmdevAccount(await getCrmdevDeps(), { workspaceId: sesion.workspaceId, userId: sesion.userId, url: entrada.url, key: entrada.key });
      crmdevListCache.invalidar(sesion.workspaceId);
      return aEstadoUi(estado, true);
    }),
  );

/** Enciende o apaga la cuenta; apagada, Atalaya no hace ninguna petición a CRMDev. */
export const cambiarCrmdev = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<CrmdevEstadoUi>("crmdev.cambiar", {}, async () => {
      const entrada = entradaApagado.parse(bruto);
      const sesion = await gestorDeEspacio();
      const estado = await setCrmdevEnabled(await getCrmdevDeps(), { workspaceId: sesion.workspaceId, enabled: entrada.enabled });
      crmdevListCache.invalidar(sesion.workspaceId);
      return aEstadoUi(estado, true);
    }),
  );

/** Clientes y proyectos de CRMDev para los selectores. Datos de fuera: solo se muestran, nunca se interpretan. */
export const listarCrmdev = createServerFn({ method: "GET" }).handler(() =>
  runUi<CrmdevListadoUi>("crmdev.listar", {}, async () => {
    const sesion = await requireSesionConAlcance();
    const deps = await getCrmdevDeps();
    // Una sola petición en vuelo por espacio y resultado reutilizado 60 s mientras la versión de la cuenta no cambie.
    const cargar = async (): Promise<CrmdevListadoUi> => {
      const { clientes, proyectos } = await listCrmdevAll(deps, sesion.workspaceId);
      return { clientes: clientes.items, proyectos: proyectos.items, posiblesMas: clientes.posiblesMas || proyectos.posiblesMas };
    };
    // La clave de la caché incluye la versión de la cuenta: un cambio hecho desde otro proceso no sirve el listado viejo.
    // Sin cuenta activa no hay caché y la lectura falla como siempre por el cerrojo del conector.
    const version = await getCrmdevVersion(deps, sesion.workspaceId);
    return version === null ? cargar() : crmdevListCache.obtener(sesion.workspaceId, version, cargar);
  }),
);

/** Vínculo guardado de una web con CRMDev: no consulta a CRMDev, así que funciona con CRMDev caído. */
export const getVinculoCrmdev = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<CrmdevVinculoUi | null>("crmdev.vinculo", {}, async () => {
      const entrada = entradaWeb.parse(bruto);
      const sesion = await requireSesionConAlcance();
      await exigirWeb(sesion, entrada.siteId);
      const web = await sesion.data.sites.get(entrada.siteId);
      return web ? vinculoDe(web.externalRefs) : null;
    }),
  );

/** Webs del espacio ya vinculadas a un proyecto de CRMDev: sale de lo guardado, no consulta a CRMDev. */
export const getProyectosVinculadosCrmdev = createServerFn({ method: "GET" }).handler(() =>
  runUi<CrmdevProyectoVinculadoUi[]>("crmdev.proyectos-vinculados", {}, async () => {
    const { data } = await requireSesionConAlcance();
    const webs = await data.sites.list();
    return webs.flatMap((w) => {
      const vinculo = vinculoDe(w.externalRefs);
      return vinculo ? [{ projectId: vinculo.projectId, siteId: w.id, siteName: w.name }] : [];
    });
  }),
);

export const vincularCrmdev = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    runUi<CrmdevVinculoUi>("crmdev.vincular", {}, async () => {
      const sesion = await gestorDeEspacio();
      const entrada = entradaVinculo.parse(data);
      return linkCrmdevProject(await getCrmdevDeps(), { workspaceId: sesion.workspaceId, siteId: entrada.siteId, projectId: entrada.projectId });
    }),
  );

/**
 * Vuelve a leer en CRMDev el proyecto ya vinculado y actualiza el nombre y el logo guardados. Sirve cuando el logo o el
 * nombre cambiaron en CRMDev después de vincular: reutiliza el enlace, así que la fecha de lectura también se actualiza.
 */
export const refrescarVinculoCrmdev = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data }) =>
    runUi<CrmdevVinculoUi>("crmdev.refrescar", {}, async () => {
      const sesion = await gestorDeEspacio();
      const { siteId } = entradaWeb.parse(data);
      await exigirWeb(sesion, siteId);
      const web = await sesion.data.sites.get(siteId);
      const vinculo = web ? vinculoDe(web.externalRefs) : null;
      // El botón solo sale con vínculo guardado; si no lo hubiera (estado viejo de la pantalla), se registra y no se toca nada.
      if (!vinculo) throw new Error("La web no está vinculada a CRMDev.");
      return linkCrmdevProject(await getCrmdevDeps(), { workspaceId: sesion.workspaceId, siteId, projectId: vinculo.projectId });
    }),
  );

export const desvincularCrmdev = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi("crmdev.desvincular", {}, async () => {
      const entrada = entradaWeb.parse(bruto);
      const sesion = await gestorDeEspacio();
      await unlinkCrmdevProject(await getCrmdevDeps(), { workspaceId: sesion.workspaceId, siteId: entrada.siteId });
      return { desvinculada: true };
    }),
  );
