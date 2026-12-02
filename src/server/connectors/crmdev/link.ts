import type { ExternalRef } from "../../../shared/site-schema";
import type { CrmdevVinculoUi } from "../../../shared/ui-contract";
import { listCrmdevAll, type CrmdevDeps } from "./account";

/** El proyecto elegido no está en la lista actual de CRMDev. */
export class CrmdevSelectionError extends Error {
  constructor() {
    super("El proyecto elegido ya no existe en CRMDev.");
    this.name = "CrmdevSelectionError";
  }
}

/** Referencia de CRMDev de una web: el id del proyecto va como `id` y el del cliente como `org`. */
export function vinculoDe(refs: readonly ExternalRef[]): CrmdevVinculoUi | null {
  const ref = refs.find((r) => r.source === "crmdev");
  if (!ref) return null;
  return { clientId: ref.org ?? null, clientName: ref.orgName ?? null, projectId: ref.id, projectName: ref.name ?? null, logo: ref.logo ?? null, nameAt: ref.nameAt ?? null };
}

/**
 * Vincula una web con un proyecto de CRMDev. Los nombres se leen de CRMDev en este momento (nunca
 * vienen del navegador) y se guardan con su fecha. Las demás referencias de la web se conservan.
 */
export async function linkCrmdevProject(
  deps: CrmdevDeps,
  input: { workspaceId: string; siteId: string; projectId: string; now?: Date },
): Promise<CrmdevVinculoUi> {
  const { clientes, proyectos } = await listCrmdevAll(deps, input.workspaceId);
  const proyecto = proyectos.items.find((p) => p.id === input.projectId);
  if (!proyecto) throw new CrmdevSelectionError();
  const cliente = proyecto.clientId ? clientes.items.find((c) => c.id === proyecto.clientId) : undefined;
  // El logo que se guarda es el del proyecto; si no tiene, el del cliente; si ninguno, null.
  const logo = proyecto.logo ?? cliente?.logo ?? null;
  const ref: ExternalRef = {
    source: "crmdev",
    id: proyecto.id,
    ...(proyecto.clientId ? { org: proyecto.clientId } : {}),
    name: proyecto.name,
    ...(cliente ? { orgName: cliente.name } : {}),
    ...(logo ? { logo } : {}),
    nameAt: (input.now ?? new Date()).toISOString(),
  };
  // Las lecturas a CRMDev ya han terminado: la mezcla con las demás referencias es una sola transacción corta.
  const actualizada = await deps.getData(input.workspaceId).sites.replaceExternalRefsOfSource(input.siteId, "crmdev", ref);
  return vinculoDe(actualizada.externalRefs) as CrmdevVinculoUi;
}

/** Quita el vínculo con CRMDev de una web y conserva las demás referencias. */
export async function unlinkCrmdevProject(deps: CrmdevDeps, input: { workspaceId: string; siteId: string }): Promise<void> {
  await deps.getData(input.workspaceId).sites.replaceExternalRefsOfSource(input.siteId, "crmdev", null);
}
