import type { Keyring } from "../../crypto/keyring";
import { getLogger } from "../../logger";
import { recipientHash } from "../../reports/secrets";
import { ConnectorInactiveError } from "../connector";
import { getCrmdevClient, type CrmdevDeps } from "./account";
import { CrmdevError } from "./client";
import { vinculoDe } from "./link";

export type MotivoSinContacto = "sin_vinculo" | "sin_cliente" | "sin_contacto" | "sin_principal";

/** Resultado de buscar el contacto. El correo va solo en memoria: quien lo recibe no lo guarda ni lo registra. */
export type ContactoDeInforme = { ok: true; correo: string; huella: string } | { ok: false; motivo: MotivoSinContacto };

const MENSAJES: Record<MotivoSinContacto, string> = {
  sin_vinculo: "Esta web no está vinculada a un proyecto de CRMDev.",
  sin_cliente: "El proyecto de CRMDev no tiene un cliente asignado.",
  sin_contacto: "El cliente no tiene un contacto con correo en CRMDev.",
  sin_principal: "El cliente tiene varios contactos y ninguno está marcado como principal en CRMDev.",
};

export const mensajeSinContacto = (motivo: MotivoSinContacto): string => MENSAJES[motivo];

/**
 * Contacto del cliente de una web: web, vínculo de proyecto en `external_refs`, cliente del proyecto y su contacto.
 * Con un solo contacto se usa; con varios, el principal; sin principal, `sin_principal`. Solo se valida el correo;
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
  if (!vinculo.clientId) return { ok: false, motivo: "sin_cliente" };
  let contactos: { email: string; primary: boolean }[];
  try {
    contactos = await (await getCrmdevClient(deps, input.workspaceId)).getClientContacts(vinculo.clientId);
  } catch (error) {
    if (!(error instanceof ConnectorInactiveError)) {
      (deps.logger ?? getLogger()).warn(
        { evento: "crmdev.contacto.fallo", workspaceId: input.workspaceId, siteId: input.siteId, codigo: error instanceof CrmdevError ? error.code : error instanceof Error ? error.name : "desconocido" },
        "Lectura del contacto en CRMDev fallida",
      );
    }
    throw error;
  }
  const elegido = contactos.length === 1 ? contactos[0] : contactos.filter((c) => c.primary).length === 1 ? contactos.find((c) => c.primary) : undefined;
  if (contactos.length === 0) return { ok: false, motivo: "sin_contacto" };
  if (!elegido) return { ok: false, motivo: "sin_principal" };
  return { ok: true, correo: elegido.email, huella: recipientHash(keyring, elegido.email) };
}
