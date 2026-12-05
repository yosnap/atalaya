import type { Keyring } from "../../crypto/keyring";
import { getLogger } from "../../logger";
import { recipientHash } from "../../reports/secrets";
import { ConnectorInactiveError } from "../connector";
import { getCrmdevClient, type CrmdevDeps } from "./account";
import { CrmdevError } from "./client";
import { vinculoDe } from "./link";

export type MotivoSinContacto = "sin_vinculo" | "sin_contacto";

/** Resultado de buscar el contacto. El correo va solo en memoria: quien lo recibe no lo guarda ni lo registra. */
export type ContactoDeInforme = { ok: true; correo: string; huella: string } | { ok: false; motivo: MotivoSinContacto };

const MENSAJES: Record<MotivoSinContacto, string> = {
  sin_vinculo: "Esta web no está vinculada a un proyecto de CRMDev.",
  sin_contacto: "El proyecto de CRMDev no tiene ningún correo: ni contacto principal ni correo del cliente.",
};

export const mensajeSinContacto = (motivo: MotivoSinContacto): string => MENSAJES[motivo];

/**
 * Contacto del cliente de una web: web, vínculo de proyecto en `external_refs`, cliente del proyecto y su contacto.
 * El correo sale de `get_project`: primero el contacto principal del cliente y, si no lo hay, el correo del cliente. Solo se valida el correo;
 * el texto que viene de CRMDev es dato. CRMDev apagado o caído se propaga como error del conector.
 */
export async function resolveReportContact(
  deps: CrmdevDeps,
  keyring: () => Keyring,
  input: { workspaceId: string; siteId: string },
): Promise<ContactoDeInforme> {
  const sitio = await deps.getData(input.workspaceId).sites.get(input.siteId);
  const vinculo = vinculoDe(sitio?.externalRefs ?? []);
  if (!vinculo) return { ok: false, motivo: "sin_vinculo" };
  if (!vinculo.projectId) return { ok: false, motivo: "sin_vinculo" };
  let contactos: { email: string; primary: boolean }[];
  try {
    contactos = await (await getCrmdevClient(deps, input.workspaceId)).getProjectContacts(vinculo.projectId);
  } catch (error) {
    if (!(error instanceof ConnectorInactiveError)) {
      (deps.logger ?? getLogger()).warn(
        { evento: "crmdev.contacto.fallo", workspaceId: input.workspaceId, siteId: input.siteId, codigo: error instanceof CrmdevError ? error.code : error instanceof Error ? error.name : "desconocido" },
        "Lectura del contacto en CRMDev fallida",
      );
    }
    throw error;
  }
  const elegido = contactos[0];
  if (!elegido) return { ok: false, motivo: "sin_contacto" };
  return { ok: true, correo: elegido.email, huella: recipientHash(keyring, elegido.email) };
}
