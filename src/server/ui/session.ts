import { asc, eq } from "drizzle-orm";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { getAuth } from "../auth";
import { getAuthDatabase, getWorkspaceData, type WorkspaceData } from "../db";
import { member, organization } from "../db/schema/auth";
import { SesionCaducadaError } from "./ui-errors";

/** Usuario, espacio y rol de una petición con sesión válida. */
export interface SesionResuelta {
  userId: string;
  userName: string;
  workspaceId: string;
  workspaceName: string;
  /** Rol en el espacio (`owner`, `admin`, `member`). */
  role: string;
}

export interface SesionDePanel {
  userId: string;
  role: string;
  userName: string;
  workspaceId: string;
  workspaceName: string;
  data: WorkspaceData;
}

/**
 * Sesión de Better Auth de unas cabeceras y espacio de trabajo del usuario (el más antiguo del que es
 * miembro), con su rol. Sin sesión o sin espacio devuelve `undefined`.
 */
export async function resolveSesion(headers: Headers): Promise<SesionResuelta | undefined> {
  const sesion = await getAuth().api.getSession({ headers });
  if (!sesion) return undefined;

  const [espacio] = await getAuthDatabase()
    .select({ id: organization.id, name: organization.name, role: member.role })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, sesion.user.id))
    .orderBy(asc(member.createdAt))
    .limit(1);
  if (!espacio) return undefined;
  return { userId: sesion.user.id, userName: sesion.user.name, workspaceId: espacio.id, workspaceName: espacio.name, role: espacio.role };
}

/** Sesión de la petición actual. Sin sesión, o sin espacio, lanza `SesionCaducadaError`. */
export async function requireSesionDePanel(): Promise<SesionDePanel> {
  const sesion = await resolveSesion(getRequestHeaders());
  if (!sesion) throw new SesionCaducadaError();
  return { ...sesion, data: getWorkspaceData(sesion.workspaceId) };
}
