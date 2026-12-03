import type { ConnectorTransport } from "../connector";
import { createCrmdevSseDouble } from "./sse-double";

/** Clave y anfitriones del doble que usan solo las pruebas de extremo a extremo. */
export const E2E_CRMDEV_KEY = "clave-e2e-crmdev-0001";
export const E2E_CRMDEV_HOST_OK = "crm.e2e.ejemplo.com";
export const E2E_CRMDEV_HOST_CAIDO = "caido.e2e.ejemplo.com";

/**
 * Transporte de CRMDev para los e2e: `crm.e2e.ejemplo.com` responde con clientes y proyectos fijos y
 * `caido.e2e.ejemplo.com` falla siempre. Cualquier otro anfitrión se rechaza sin salir a la red.
 */
export function createE2eCrmdevTransport(): ConnectorTransport {
  const ok = createCrmdevSseDouble({
    host: E2E_CRMDEV_HOST_OK,
    key: E2E_CRMDEV_KEY,
    clients: [
      { id: "cli-1", name: "Cliente Aurora", logo: "https://logos.ejemplo.com/aurora.png" },
      { id: "cli-2", name: "Cliente Brisa" },
    ],
    projects: [
      { id: "pro-1", name: "Web Aurora", status: "active", clientId: "cli-1" },
      { id: "pro-2", name: "Tienda Brisa", status: "active", clientId: "cli-2", logo: "https://logos.ejemplo.com/brisa.png" },
    ],
  });
  const caido = createCrmdevSseDouble({ host: E2E_CRMDEV_HOST_CAIDO, streamStatus: 503 });
  return async (peticion) => {
    const host = new URL(peticion.url).hostname;
    if (host === E2E_CRMDEV_HOST_OK) return ok.transport(peticion);
    if (host === E2E_CRMDEV_HOST_CAIDO) return caido.transport(peticion);
    throw new Error("Anfitrión no permitido en el doble de CRMDev.");
  };
}
