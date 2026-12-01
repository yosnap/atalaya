import type { ExternalRef } from "../../../shared/site-schema";
import type { CrmdevVinculoUi } from "../../../shared/ui-contract";
import { SiteNotFoundError, type WorkspaceData } from "../../db";
import { listCrmdevClients, listCrmdevProjects, type CrmdevDeps } from "./account";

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
  return { clientId: ref.org ?? null, clientName: ref.orgName ?? null, projectId: ref.id, projectName: ref.name ?? null, nameAt: ref.nameAt ?? null };
}

/**
 * Vincula una web con un proyecto de CRMDev. Los nombres se leen de CRMDev en este momento (nunca
 * vienen del navegador) y se guardan con su fecha. Las demás referencias de la web se conservan.
 */
export async function linkCrmdevProject(
  deps: CrmdevDeps,
  input: { workspaceId: string; siteId: string; projectId: string; now?: Date },
): Promise<CrmdevVinculoUi> {
  const [clientes, proyectos] = await Promise.all([listCrmdevClients(deps, input.workspaceId), listCrmdevProjects(deps, input.workspaceId)]);
  const proyecto = proyectos.items.find((p) => p.id === input.projectId);
  if (!proyecto) throw new CrmdevSelectionError();
  const cliente = proyecto.clientId ? clientes.items.find((c) => c.id === proyecto.clientId) : undefined;
  const ref: ExternalRef = {
    source: "crmdev",
    id: proyecto.id,
    ...(proyecto.clientId ? { org: proyecto.clientId } : {}),
    name: proyecto.name,
    ...(cliente ? { orgName: cliente.name } : {}),
    nameAt: (input.now ?? new Date()).toISOString(),
  };
  return guardarRef(deps.getData(input.workspaceId), input.siteId, ref);
}

async function guardarRef(data: WorkspaceData, siteId: string, ref: ExternalRef | null): Promise<CrmdevVinculoUi> {
  const web = await data.sites.get(siteId);
  if (!web) throw new SiteNotFoundError();
  const otras = web.externalRefs.filter((r) => r.source !== "crmdev");
  const actualizada = await data.sites.setExternalRefs(siteId, ref ? [...otras, ref] : otras);
  return vinculoDe(actualizada.externalRefs) as CrmdevVinculoUi;
}

/** Quita el vínculo con CRMDev de una web y conserva las demás referencias. */
export async function unlinkCrmdevProject(deps: CrmdevDeps, input: { workspaceId: string; siteId: string }): Promise<void> {
  const data = deps.getData(input.workspaceId);
  const web = await data.sites.get(input.siteId);
  if (!web) throw new SiteNotFoundError();
  await data.sites.setExternalRefs(input.siteId, web.externalRefs.filter((r) => r.source !== "crmdev"));
}
