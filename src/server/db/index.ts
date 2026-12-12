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
export { AlertItemNotFoundError, ArchivedGoalRuleError, BuiltinRuleError } from "./repositories/alerts";
export {
  ConnectionNotFoundError,
  ExternalRefTakenError,
  InvalidCursorError,
  ReportNotFoundError,
  SiteDomainTakenError,
  SiteNotFoundError,
} from "./errors";
export { MODULES, type ModuleName } from "./schema/core";
export { findApiKeyByHash, touchApiKey, type ApiKeySummary, type StoredApiKey } from "./repositories/api-keys";
export { consumeRateLimit, purgeRateLimits, windowStartFor } from "./repositories/rate-limit";
export { claimPendingSyncRequests, claimRescheduleRequests, type SyncRequestSummary } from "./repositories/sync-requests";
export { listWorkspacesWithStaleSyncJobs, type SyncJobSummary } from "./repositories/sync-jobs";
export { listWorkspaceSchedules } from "./repositories/workspace-settings";
export { listActiveSeoAudits, type ActiveSeoAudit } from "./repositories/seo";
export { listUptimeDue, listSitesWithWatchedUrls, podarComprobacionesUptime, WatchedUrlLimitError, type UptimeDue, type CwvDue } from "./repositories/uptime";
