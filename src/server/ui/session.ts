import { and, asc, eq } from "drizzle-orm";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { getAuth } from "../auth";
import { getAuthDatabase, getWorkspaceData, type WorkspaceData } from "../db";
import { member, organization, siteCollaborator } from "../db/schema/auth";
import { SiteNotFoundError } from "../db/errors";
import { esGestorDeEspacio } from "../../shared/roles";
import type { CollaboratorPermission } from "../../shared/collaborators";
import { SesionCaducadaError, SinPermisoError } from "./ui-errors";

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

/** Permisos de colaborador que tiene una persona en una web. Un gestor tiene todos. */
export interface AccesoWeb {
  /** Web del espacio, si existe. */
  web: { id: string; name: string; domain: string };
  permisos: Set<string>;
}

/**
 * Sesión con el alcance ya acotado: además del espacio y el rol, qué webs puede ver esta persona y con qué
 * permisos. Para un gestor del espacio son todas y con todos los permisos; para un colaborador, solo las que
 * tenga activas en `site_collaborator`.
 */
export interface SesionConAlcance extends SesionDePanel {
  /** `null` si es gestor: ve todas las webs del espacio. */
  permisosPorWeb: Map<string, Set<string>> | null;
}

/** Carga los permisos por web de un colaborador; un gestor no necesita consulta. */
export async function cargarAlcance(sesion: SesionDePanel): Promise<SesionConAlcance> {
  if (esGestorDeEspacio(sesion.role)) return { ...sesion, permisosPorWeb: null };
  const filas = await getAuthDatabase()
    .select({ siteId: siteCollaborator.siteId, permissions: siteCollaborator.permissions })
    .from(siteCollaborator)
    .where(and(eq(siteCollaborator.userId, sesion.userId), eq(siteCollaborator.state, "activo")));
  const permisosPorWeb = new Map<string, Set<string>>();
  for (const fila of filas) {
    if (fila.siteId) permisosPorWeb.set(fila.siteId, new Set(fila.permissions));
  }
  return { ...sesion, permisosPorWeb };
}

/** Sesión de la petición actual con su alcance por web. Sin sesión, lanza `SesionCaducadaError`. */
export async function requireSesionConAlcance(): Promise<SesionConAlcance> {
  return cargarAlcance(await requireSesionDePanel());
}

/**
 * Única puerta a una web desde una server function: comprueba que la web es del espacio y que esta persona
 * puede verla (y, si se pide, con ese permiso). Un colaborador sin la web recibe «no encontrada»: no se le
 * confirma siquiera que exista. Un gestor pasa siempre.
 */
export async function exigirWeb(sesion: SesionConAlcance, siteId: string, permiso?: CollaboratorPermission): Promise<{ id: string; name: string; domain: string }> {
  if (!sesion.permisosPorWeb) {
    const web = await sesion.data.sites.get(siteId);
    if (!web) throw new SiteNotFoundError();
    return web;
  }
  const permisos = sesion.permisosPorWeb.get(siteId);
  if (!permisos) throw new SiteNotFoundError();
  if (permiso && !permisos.has(permiso)) throw new SinPermisoError();
  const web = await sesion.data.sites.get(siteId);
  if (!web) throw new SiteNotFoundError();
  return web;
}
