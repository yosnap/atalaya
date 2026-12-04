import { createGuardedRequester, type ConnectorTransport } from "../connectors/connector";
import { withReadAllowlist } from "../connectors/read-endpoints";
import { clasificarErrorEscritura } from "../connectors/ads/ads-write-requester";
import { withWriteAllowlist } from "../connectors/write-endpoints";
import { WriteDefinitivelyFailedError } from "./service";
import type { RegistroEscrituras, WriteActionDefinition } from "./service";

/** Lo que hace falta saber del contenedor de GTM, ya resuelto dentro del espacio. */
export interface ContextoGtm {
  /** `accounts/{cuenta}/containers/{contenedor}`. */
  contenedor: string;
  providerAccountId: string;
  connectionId: string;
}

export interface GtmWriteDeps {
  contexto: (workspaceId: string, siteId: string) => Promise<ContextoGtm>;
  /** `Authorization` vigente para la cuenta de Google del espacio. */
  autorizacion: (contexto: ContextoGtm, workspaceId: string) => Promise<string>;
  transport: ConnectorTransport;
  isActive: (scope: { workspaceId: string; siteId?: string }) => Promise<boolean> | boolean;
}

/** GTM es del módulo de analíticas, no del de SEO: comparte cerrojo con GA4 y Search Console. */
const GTM_BASE = "https://tagmanager.googleapis.com/tagmanager/v2";

/**
 * Publica una versión **concreta** que ya existe en el contenedor. No crea versiones ni toca etiquetas ni
 * activadores. Después verifica leyendo la versión en vivo: si la publicada no es la que quedó activa, el cambio
 * no se da por bueno.
 */
export function accionesGtm(deps: GtmWriteDeps): RegistroEscrituras {
  const leer = async (workspaceId: string, siteId: string, url: string): Promise<Record<string, unknown>> => {
    const contexto = await deps.contexto(workspaceId, siteId);
    const requester = createGuardedRequester({
      transport: withReadAllowlist(deps.transport),
      isActive: deps.isActive,
      module: "analiticas",
      getAuthorization: () => deps.autorizacion(contexto, workspaceId),
    });
    const respuesta = await requester({ workspaceId, siteId }, { url });
    if (respuesta.status < 200 || respuesta.status >= 300) throw new WriteDefinitivelyFailedError("lectura_rechazada");
    try {
      return JSON.parse(respuesta.body) as Record<string, unknown>;
    } catch {
      throw new WriteDefinitivelyFailedError("respuesta_ilegible");
    }
  };

  const accion: WriteActionDefinition = {
    platform: "gtm",
    action: "publicar_version",
    module: "analiticas",
    async previsualizar({ workspaceId, siteId, target }) {
      const contexto = await deps.contexto(workspaceId, siteId);
      const version = await leer(workspaceId, siteId, `${GTM_BASE}/${contexto.contenedor}/versions/${encodeURIComponent(target)}`);
      const viva = await leer(workspaceId, siteId, `${GTM_BASE}/${contexto.contenedor}/versions:live`);
      if (!version.containerVersionId) throw new WriteDefinitivelyFailedError("version_no_encontrada");
      return {
        antes: { versionEnVivo: String(viva.containerVersionId ?? "") || null, nombreEnVivo: String(viva.name ?? "") },
        despues: {
          version: String(version.containerVersionId),
          nombre: String(version.name ?? ""),
          etiquetas: Array.isArray(version.tag) ? version.tag.length : 0,
          activadores: Array.isArray(version.trigger) ? version.trigger.length : 0,
        },
        adAccountId: null,
        providerAccountId: contexto.providerAccountId,
        connectionId: contexto.connectionId,
      };
    },
    async escribir({ workspaceId, siteId, target, permit }) {
      const contexto = await deps.contexto(workspaceId, siteId);
      const autorizacion = await deps.autorizacion(contexto, workspaceId);
      // El permiso de escritura lo exige la lista cerrada; la credencial la añade el requester, como en lectura.
      const escribir = createGuardedRequester({
        transport: withWriteAllowlist(deps.transport),
        isActive: deps.isActive,
        module: "analiticas",
        getAuthorization: () => autorizacion,
      });
      const respuesta = await escribir({ workspaceId, siteId }, { url: `${GTM_BASE}/${contexto.contenedor}/versions/${encodeURIComponent(target)}:publish`, method: "POST", body: "{}", writePermit: permit });
      // Un 4xx es rechazo definitivo (no se publicó nada); un 5xx deja la duda y el servicio lo marca `dudosa`.
      const rechazo = clasificarErrorEscritura(respuesta.status);
      if (rechazo) throw new WriteDefinitivelyFailedError(`gtm_${rechazo.code}`);
      if (respuesta.status < 200 || respuesta.status >= 300) throw new Error(`respuesta_${respuesta.status}`);
    },
    async verificar({ workspaceId, siteId, despues }) {
      const contexto = await deps.contexto(workspaceId, siteId);
      const viva = await leer(workspaceId, siteId, `${GTM_BASE}/${contexto.contenedor}/versions:live`);
      const observado = { versionEnVivo: String(viva.containerVersionId ?? "") || null, nombreEnVivo: String(viva.name ?? "") };
      return { coincide: observado.versionEnVivo === despues.version, observado };
    },
  };

  return { "gtm:publicar_version": accion };
}
