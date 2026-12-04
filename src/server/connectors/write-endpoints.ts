import type { ConnectorRequest, ConnectorTransport } from "./connector";
import { ADS_REST_MAX_BYTES, ADS_REST_TIMEOUT_MS, GOOGLE_ADS_API_VERSION, GOOGLE_ADS_HOST, META_GRAPH_API_VERSION, META_GRAPH_HOST } from "./ads/constants";
import { isIssuedWritePermit, WritePermitRequiredError } from "./write-permit";

/**
 * Lista cerrada de llamadas de **escritura** a plataformas externas. Es el único camino por el que Atalaya
 * modifica algo fuera de casa, y por eso está separada de la de lectura: lo que no está aquí no sale.
 *
 * Reglas que se verifican en las pruebas:
 * - Ningún método destructivo: no existe `DELETE` en el tipo de petición ni en esta lista.
 * - Ninguna entrada aparece también en la lista de lectura (un POST de lectura no puede colarse como escritura).
 * - Toda entrada exige un permiso emitido tras confirmar el cambio (`WritePermit`).
 */

/** Métodos admitidos al escribir. `DELETE` no está y no debe estarlo: nada borra. */
export const WRITE_METHODS = ["POST", "PATCH", "PUT"] as const;
export type WriteMethod = (typeof WRITE_METHODS)[number];

/** Una escritura permitida: host, método y ruta cerrados, con los límites de esa llamada. */
export interface WriteEndpoint {
  id: string;
  /** Acción del registro cerrado de escrituras a la que sirve. */
  action: "pausar" | "reactivar" | "presupuesto" | "publicar_version";
  platform: "google_ads" | "meta" | "gtm";
  host: string;
  method: WriteMethod;
  /** Ruta completa (sin consulta) que debe cumplirse. */
  path: RegExp;
  /** Ruta concreta de ejemplo que `path` debe aceptar; la usa la prueba de enumeración. */
  example: string;
  timeoutMs: number;
  maxBytes: number;
}

const KB = 1024;
const SEG = "[^/?#]+";
const GOOGLE_ADS = `/${GOOGLE_ADS_API_VERSION}`;
const META = `/${META_GRAPH_API_VERSION.replace(".", "\\.")}`;

function escritura(id: string, action: WriteEndpoint["action"], platform: WriteEndpoint["platform"], host: string, method: WriteMethod, path: string, example: string, timeoutMs: number, maxBytes: number): WriteEndpoint {
  return { id, action, platform, host, method, path: new RegExp(`^${path}$`), example, timeoutMs, maxBytes };
}

export const WRITE_ENDPOINTS: readonly WriteEndpoint[] = [
  // Google Ads: mutaciones por recurso. `validateOnly` se usa en el preview; aquí va la escritura real.
  escritura("googleAds.campaignsMutate", "pausar", "google_ads", GOOGLE_ADS_HOST, "POST", `${GOOGLE_ADS}/customers/[0-9]{10}/campaigns:mutate`, `/${GOOGLE_ADS_API_VERSION}/customers/1234567890/campaigns:mutate`, ADS_REST_TIMEOUT_MS, ADS_REST_MAX_BYTES),
  escritura("googleAds.campaignBudgetsMutate", "presupuesto", "google_ads", GOOGLE_ADS_HOST, "POST", `${GOOGLE_ADS}/customers/[0-9]{10}/campaignBudgets:mutate`, `/${GOOGLE_ADS_API_VERSION}/customers/1234567890/campaignBudgets:mutate`, ADS_REST_TIMEOUT_MS, ADS_REST_MAX_BYTES),
  // Meta: la actualización de un objeto de la Graph API es un POST al propio nodo; el cuerpo lleva solo los campos.
  escritura("meta.campaignUpdate", "pausar", "meta", META_GRAPH_HOST, "POST", `${META}/[0-9]{1,25}`, `/${META_GRAPH_API_VERSION}/1234567890`, ADS_REST_TIMEOUT_MS, ADS_REST_MAX_BYTES),
  // GTM: publicar una versión ya creada del contenedor. No crea ni borra etiquetas.
  escritura("gtm.publishVersion", "publicar_version", "gtm", "tagmanager.googleapis.com", "POST", `/tagmanager/v2/accounts/${SEG}/containers/${SEG}/versions/${SEG}:publish`, "/tagmanager/v2/accounts/1/containers/2/versions/3:publish", 20_000, 512 * KB),
];

/** Escritura fuera de la lista cerrada: no se hizo ninguna petición. */
export class WriteEndpointNotAllowedError extends Error {
  constructor(readonly host: string, readonly method: string) {
    super(`Escritura fuera de la lista permitida: ${method} ${host}.`);
    this.name = "WriteEndpointNotAllowedError";
  }
}

/** Devuelve la entrada que cubre la petición, o `undefined`. Solo HTTPS, puerto por defecto, sin credenciales ni fragmento. */
export function findWriteEndpoint(peticion: Pick<ConnectorRequest, "url" | "method">): WriteEndpoint | undefined {
  let url: URL;
  try {
    url = new URL(peticion.url);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "" || url.hash !== "") return undefined;
  const metodo = peticion.method;
  return WRITE_ENDPOINTS.find((e) => e.host === url.hostname && e.method === metodo && e.path.test(url.pathname));
}

/**
 * Envuelve un transporte para escrituras: rechaza lo que no esté en la lista, exige el permiso emitido tras
 * confirmar, y aplica los límites de la entrada. No reintenta nunca: una escritura no se repite sola.
 */
export function withWriteAllowlist(transport: ConnectorTransport): ConnectorTransport {
  return async (peticion) => {
    const permitido = findWriteEndpoint(peticion);
    if (!permitido) throw new WriteEndpointNotAllowedError(hostSeguro(peticion.url), peticion.method ?? "GET");
    if (peticion.writePermit === undefined) throw new WritePermitRequiredError(permitido.id);
    if (!isIssuedWritePermit(peticion.writePermit)) throw new WritePermitRequiredError(permitido.id);
    return transport({ ...peticion, timeoutMs: peticion.timeoutMs ?? permitido.timeoutMs, maxBytes: peticion.maxBytes ?? permitido.maxBytes });
  };
}

function hostSeguro(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "url-invalida";
  }
}
