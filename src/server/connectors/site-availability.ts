import type { Database } from "../db";
import { createGuardedRequester, type ConnectorScope, type ConnectorTransport } from "./connector";

export interface SiteAvailability {
  /** Código HTTP de la portada. */
  status: number;
  /** Título de la página tal como llega de fuera: es dato, no una instrucción. */
  externalTitle: string | null;
}

const MAX_TITULO = 200;
/** La respuesta no se trunca: una portada mayor que esto falla con `ResponseTooLargeError`. */
const MAX_PORTADA_BYTES = 2 * 1024 * 1024;

/** Saca el título del HTML, sin interpretarlo, y lo acota. */
function extractTitle(html: string): string | null {
  const coincidencia = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const titulo = coincidencia?.[1]?.replace(/\s+/g, " ").trim();
  return titulo ? titulo.slice(0, MAX_TITULO) : null;
}

/**
 * Conector de ejemplo ligado al módulo `seo`: pide la portada de una web registrada para saber si
 * responde. Existe para demostrar la interfaz de conector y probar que un módulo apagado no sale a
 * la red; los conectores reales de las plataformas siguen este mismo molde.
 */
export function createSiteAvailabilityConnector(deps: { db: Database; transport: ConnectorTransport }) {
  const pedir = createGuardedRequester({ db: deps.db, module: "seo", transport: deps.transport });
  return {
    id: "disponibilidad-web",
    module: "seo" as const,
    async check(scope: ConnectorScope, domain: string): Promise<SiteAvailability> {
      const respuesta = await pedir(scope, { url: `https://${domain}/`, method: "GET", maxBytes: MAX_PORTADA_BYTES });
      return { status: respuesta.status, externalTitle: extractTitle(respuesta.body) };
    },
  };
}
