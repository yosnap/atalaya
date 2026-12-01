import { Keyring } from "../crypto/keyring";
import { getDatabase, type Database, type DbRole } from "./connection";
import { createApiKeysRepository } from "./repositories/api-keys";
import { createConnectionsRepository } from "./repositories/connections";
import { createMetricsRepository } from "./repositories/metrics";
import { createModulesRepository } from "./repositories/modules";
import { createProviderAccountsRepository } from "./repositories/provider-accounts";
import { createSitesRepository } from "./repositories/sites";
import { createWorkspaceSettingsRepository } from "./repositories/workspace-settings";

/**
 * Única puerta de entrada a los datos del núcleo: obliga a indicar el espacio de trabajo y
 * todo lo que devuelve va filtrado por él. Ninguna lectura cruza organizaciones.
 */
export function forWorkspace(db: Database, workspaceId: string, keyring: () => Keyring = () => Keyring.fromEnv()) {
  if (typeof workspaceId !== "string" || workspaceId.trim() === "") {
    throw new Error("Se necesita el espacio de trabajo para acceder a los datos.");
  }
  return {
    workspaceId,
    sites: createSitesRepository(db, workspaceId),
    connections: createConnectionsRepository(db, workspaceId, keyring),
    providerAccounts: createProviderAccountsRepository(db, workspaceId, keyring),
    settings: createWorkspaceSettingsRepository(db, workspaceId),
    metrics: createMetricsRepository(db, workspaceId),
    modules: createModulesRepository(db, workspaceId),
    apiKeys: createApiKeysRepository(db, workspaceId),
  };
}

export type WorkspaceData = ReturnType<typeof forWorkspace>;

/** Acceso a los datos de un espacio con el rol de base de datos indicado (web por defecto). */
export function getWorkspaceData(workspaceId: string, role: Exclude<DbRole, "owner"> = "web"): WorkspaceData {
  return forWorkspace(getDatabase(role), workspaceId);
}
