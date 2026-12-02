import { createGuardedRequester, type ConnectorTransport } from "../../connectors/connector";
import { withReadAllowlist } from "../../connectors/read-endpoints";

/** Aviso que ve el usuario cuando falta `GOOGLE_PUBLIC_DATA_API_KEY`. */
export const GOOGLE_PUBLIC_KEY_MISSING_NOTICE = "Falta la clave de Google para Core Web Vitals";

/** `true` si hay clave: sin ella, CrUX y PageSpeed están desactivados y no sale ninguna petición. */
export const isGooglePublicDataEnabled = (apiKey: string | undefined): boolean => Boolean(apiKey);

/**
 * Requester de CrUX y PageSpeed. La clave solo la añade el requester a la consulta de la URL;
 * sin clave el cerrojo está cerrado y no se toca el transporte.
 */
export function createGooglePublicRequester(deps: { transport: ConnectorTransport; apiKey: string | undefined }) {
  const { apiKey } = deps;
  return createGuardedRequester({
    isActive: () => isGooglePublicDataEnabled(apiKey),
    label: "google-publico",
    transport: withReadAllowlist(deps.transport),
    getQueryAuth: () => (apiKey ? { name: "key", value: apiKey } : undefined),
  });
}
