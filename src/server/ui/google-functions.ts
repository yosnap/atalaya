import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { disconnectGoogleAccount } from "../oauth/google";
import { getGoogleDeps, getGoogleTokens } from "../oauth/runtime";
import { esGestorDeEspacio } from "../../shared/roles";
import { linkGoogleResource, listGa4Properties, listGtmContainers, listSearchConsoleSites, unlinkGoogleResource, type GoogleResourceDeps } from "../sources/google/resources";
import { GoogleResourceError } from "../sources/google/resources";
import { runUi } from "./run-ui";
import { requireSesionDePanel } from "./session";
import { ConexionPermissionError } from "./ui-errors";

const entradaDesconexion = z.object({ accountId: z.uuid() });

/** Desconecta una cuenta de Google del espacio (solo propietario o administrador). Conserva las métricas. */
export const desconectarGoogle = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaDesconexion.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("google.desconectar", { accountId: entrada.accountId }, async () => {
      const sesion = await requireSesionDePanel();
      if (!esGestorDeEspacio(sesion.role)) throw new ConexionPermissionError();
      const tokens = getGoogleTokens();
      return disconnectGoogleAccount({ ...getGoogleDeps().oauth, ...(tokens ? { tokens } : {}) }, { workspaceId: sesion.workspaceId, accountId: entrada.accountId });
    }),
  );

const entradaListado = z.object({ siteId: z.uuid(), accountId: z.uuid(), source: z.enum(["ga4", "gtm", "search_console"]) });
const entradaVinculo = entradaListado.extend({ resourceId: z.string().trim().min(1).max(300) });
const entradaDesvinculo = z.object({ connectionId: z.uuid() });

/** Dependencias del listado y enlace de recursos; sin cliente OAuth de lectura no hay tokens y no se sale. */
function recursosDeps(): GoogleResourceDeps {
  const tokens = getGoogleTokens();
  if (!tokens) throw new GoogleResourceError("scope_insuficiente", "La conexión con Google no está configurada en este servidor.");
  const { oauth } = getGoogleDeps();
  return { db: oauth.db, getData: oauth.getData, transport: oauth.transport, tokens };
}

async function gestorDeEspacio() {
  const sesion = await requireSesionDePanel();
  if (!esGestorDeEspacio(sesion.role)) throw new ConexionPermissionError();
  return sesion;
}

/** Lista los recursos de Google que la cuenta puede enlazar a una web (propiedades GA4, contenedores GTM o sitios de Search Console). */
export const listarRecursosGoogle = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaListado.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("google.listar-recursos", entrada, async () => {
      const sesion = await gestorDeEspacio();
      const alcance = { workspaceId: sesion.workspaceId, siteId: entrada.siteId, accountId: entrada.accountId };
      const deps = recursosDeps();
      if (entrada.source === "ga4") return { source: entrada.source, items: (await listGa4Properties(deps, alcance)).map((p) => ({ id: p.propertyId, label: p.name, detail: p.accountName })) };
      if (entrada.source === "gtm") return { source: entrada.source, items: (await listGtmContainers(deps, alcance)).map((c) => ({ id: c.resourceId, label: c.name, detail: c.publicId })) };
      return { source: entrada.source, items: (await listSearchConsoleSites(deps, alcance)).map((s) => ({ id: s.siteUrl, label: s.siteUrl, detail: s.permissionLevel })) };
    }),
  );

/** Enlaza un recurso de Google a una web y pide el relleno inicial. */
export const vincularRecursoGoogle = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaVinculo.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("google.vincular-recurso", { siteId: entrada.siteId, accountId: entrada.accountId, source: entrada.source }, async () => {
      const sesion = await gestorDeEspacio();
      const { connection, backfillRequested } = await linkGoogleResource(recursosDeps(), { ...entrada, workspaceId: sesion.workspaceId });
      return { connectionId: connection.id, label: connection.resourceLabel, backfillRequested };
    }),
  );

/** Desvincula una fuente de Google de una web; conserva las métricas. */
export const desvincularRecursoGoogle = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaDesvinculo.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi("google.desvincular-recurso", entrada, async () => {
      const sesion = await gestorDeEspacio();
      await unlinkGoogleResource(recursosDeps(), { workspaceId: sesion.workspaceId, connectionId: entrada.connectionId });
      return { desvinculada: true };
    }),
  );
