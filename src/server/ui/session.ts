import { asc, eq } from "drizzle-orm";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { getAuth } from "../auth";
import { getAuthDatabase, getWorkspaceData, type WorkspaceData } from "../db";
import { member, organization } from "../db/schema/auth";
import { SesionCaducadaError } from "./ui-errors";

export interface SesionDePanel {
  userId: string;
  userName: string;
  workspaceId: string;
  workspaceName: string;
  data: WorkspaceData;
}

/**
 * Sesión de Better Auth de la petición actual y espacio de trabajo del usuario (el más antiguo del
 * que es miembro). Sin sesión, o sin espacio, lanza `SesionCaducadaError`.
 */
export async function requireSesionDePanel(): Promise<SesionDePanel> {
  const sesion = await getAuth().api.getSession({ headers: getRequestHeaders() });
  if (!sesion) throw new SesionCaducadaError();

  const [espacio] = await getAuthDatabase()
    .select({ id: organization.id, name: organization.name })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, sesion.user.id))
    .orderBy(asc(member.createdAt))
    .limit(1);
  if (!espacio) throw new SesionCaducadaError();

  return {
    userId: sesion.user.id,
    userName: sesion.user.name,
    workspaceId: espacio.id,
    workspaceName: espacio.name,
    data: getWorkspaceData(espacio.id),
  };
}
