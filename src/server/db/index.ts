/**
 * API pública de la capa de acceso a datos. La conexión (`./connection`) es privada de este
 * directorio: el resto del servidor solo entra por `forWorkspace` o `getWorkspaceData`.
 */
export { closeDatabases } from "./connection";
export { getAuthDatabase } from "./auth-database";
export { getWorkerConnectionUrl, getWorkerDatabase } from "./worker-database";
export type { Database } from "./connection";
export { forWorkspace, getWorkspaceData, type WorkspaceData } from "./workspace-data";
export { isModuleActive } from "./repositories/modules";
export {
  ConnectionNotFoundError,
  ExternalRefTakenError,
  InvalidCursorError,
  SiteDomainTakenError,
  SiteNotFoundError,
} from "./errors";
export { MODULES, type ModuleName } from "./schema/core";
export { findApiKeyByHash, touchApiKey, type ApiKeySummary, type StoredApiKey } from "./repositories/api-keys";
export { REGISTRATION_STATE_ID } from "./schema/access";
export { consumeRateLimit, purgeRateLimits, windowStartFor } from "./repositories/rate-limit";
