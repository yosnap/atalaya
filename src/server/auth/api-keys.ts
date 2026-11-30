import { z } from "zod";
import type { WorkspaceData } from "../db";
import type { ApiKeySummary } from "../db";
import { scopeListSchema } from "../../shared/scopes";
import { getLogger } from "../logger";
import { generateApiKey } from "./api-key-format";

/** Roles del espacio que pueden emitir y revocar claves. */
export const KEY_MANAGER_ROLES = ["owner", "admin"] as const;

export class KeyPermissionError extends Error {
  constructor() {
    super("Solo el propietario y los administradores del espacio pueden emitir o revocar claves de API.");
    this.name = "KeyPermissionError";
  }
}

export class ApiKeyNotFoundError extends Error {
  constructor() {
    super("La clave no existe en este espacio o ya está revocada.");
    this.name = "ApiKeyNotFoundError";
  }
}

export const issueKeySchema = z.object({
  name: z.string().trim().min(1, "Indica un nombre para la clave.").max(80, "El nombre no puede pasar de 80 caracteres."),
  scopes: scopeListSchema,
  expiresAt: z.date().nullable().optional(),
});

export type IssuedApiKey = ApiKeySummary & {
  /** Clave completa. Solo existe en esta respuesta: no se puede volver a consultar. */
  key: string;
};

async function assertCanManage(workspace: WorkspaceData, actorUserId: string, accion: string): Promise<void> {
  const role = await workspace.apiKeys.roleOf(actorUserId);
  if (role === null || !(KEY_MANAGER_ROLES as readonly string[]).includes(role)) {
    getLogger().warn(
      { evento: "claves.rechazo", accion, espacio: workspace.workspaceId, usuario: actorUserId, rol: role ?? "ninguno" },
      "Rechazada la gestión de claves de API por falta de permiso",
    );
    throw new KeyPermissionError();
  }
}

/** Emite una clave ligada al espacio. Devuelve la clave en claro una única vez. */
export async function issueApiKey(
  workspace: WorkspaceData,
  actorUserId: string,
  entrada: z.input<typeof issueKeySchema>,
): Promise<IssuedApiKey> {
  await assertCanManage(workspace, actorUserId, "emitir");
  const datos = issueKeySchema.parse(entrada);
  const generada = generateApiKey();
  const resumen = await workspace.apiKeys.create({
    name: datos.name,
    prefix: generada.prefix,
    keyHash: generada.hash,
    scopes: datos.scopes,
    createdBy: actorUserId,
    expiresAt: datos.expiresAt ?? null,
  });
  getLogger().info(
    { evento: "claves.emitida", espacio: workspace.workspaceId, claveId: resumen.id, usuario: actorUserId, scopes: datos.scopes },
    "Clave de API emitida",
  );
  return { ...resumen, key: generada.key };
}

export async function revokeApiKey(workspace: WorkspaceData, actorUserId: string, keyId: string): Promise<void> {
  await assertCanManage(workspace, actorUserId, "revocar");
  if (!(await workspace.apiKeys.revoke(keyId))) throw new ApiKeyNotFoundError();
  getLogger().info(
    { evento: "claves.revocada", espacio: workspace.workspaceId, claveId: keyId, usuario: actorUserId },
    "Clave de API revocada",
  );
}

export async function listApiKeys(workspace: WorkspaceData, actorUserId: string): Promise<ApiKeySummary[]> {
  await assertCanManage(workspace, actorUserId, "listar");
  return workspace.apiKeys.list();
}
