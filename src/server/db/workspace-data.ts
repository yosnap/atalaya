import { Keyring } from "../crypto/keyring";
import { getDatabase, type Database, type DbRole } from "./connection";
import { createAdAccountsRepository } from "./repositories/ad-accounts";
import { createAdCampaignsRepository } from "./repositories/ad-campaigns";
import { createAlertsRepository } from "./repositories/alerts";
import { createApiKeysRepository } from "./repositories/api-keys";
import { createFxRatesRepository } from "./repositories/fx-rates";
import { createGtmFindingsRepository } from "./repositories/gtm-findings";
import { createConnectionsRepository } from "./repositories/connections";
import { createOauthStatesRepository } from "./repositories/oauth-states";
import { createMetricsRepository } from "./repositories/metrics";
import { createModulesRepository } from "./repositories/modules";
import { createProviderAccountsRepository } from "./repositories/provider-accounts";
import { createSeoRepository } from "./repositories/seo";
import { createAdvisorRepository } from "./repositories/advisor";
import { createWritesRepository } from "./repositories/writes";
import { createSeoIssuesRepository } from "./repositories/seo-issues";
import { createSeoCrawlerRepository } from "./repositories/seo-crawler";
import { createSeoIndexStatusRepository } from "./repositories/seo-index-status";
import { createSeoRanksRepository } from "./repositories/seo-ranks";
import { createSeoResearchRepository } from "./repositories/seo-research";
import { createSeoGeoRepository } from "./repositories/seo-geo";
import { createSeoBacklinksRepository, createSeoCompetitorsRepository } from "./repositories/seo-competitors";
import { createSeoFeaturesRepository } from "./repositories/seo-features";
import { createSeoKeywordsRepository } from "./repositories/seo-keywords";
import { createSiteKeyPagesRepository } from "./repositories/site-key-pages";
import { createReportAiSummariesRepository } from "./repositories/report-ai-summaries";
import { createReportBrandingRepository } from "./repositories/report-branding";
import { createReportsRepository } from "./repositories/reports";
import { createSitesRepository } from "./repositories/sites";
import { createSyncJobsRepository } from "./repositories/sync-jobs";
import { createSyncRequestsRepository } from "./repositories/sync-requests";
import { createUptimeRepository } from "./repositories/uptime";
import { createTagChecksRepository } from "./repositories/tag-checks";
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
    oauthStates: createOauthStatesRepository(db, workspaceId, keyring),
    providerAccounts: createProviderAccountsRepository(db, workspaceId, keyring),
    settings: createWorkspaceSettingsRepository(db, workspaceId),
    syncJobs: createSyncJobsRepository(db, workspaceId),
    syncRequests: createSyncRequestsRepository(db, workspaceId),
    metrics: createMetricsRepository(db, workspaceId),
    gtmFindings: createGtmFindingsRepository(db, workspaceId),
    tagChecks: createTagChecksRepository(db, workspaceId),
    siteKeyPages: createSiteKeyPagesRepository(db, workspaceId),
    seo: createSeoRepository(db, workspaceId),
    seoFeatures: createSeoFeaturesRepository(db, workspaceId),
    seoKeywords: createSeoKeywordsRepository(db, workspaceId),
    seoRanks: createSeoRanksRepository(db, workspaceId),
    seoIndexStatus: createSeoIndexStatusRepository(db, workspaceId),
    crawler: createSeoCrawlerRepository(db, workspaceId),
    seoResearch: createSeoResearchRepository(db, workspaceId),
    seoCompetitors: createSeoCompetitorsRepository(db, workspaceId),
    seoBacklinks: createSeoBacklinksRepository(db, workspaceId),
    seoGeo: createSeoGeoRepository(db, workspaceId),
    seoIssues: createSeoIssuesRepository(db, workspaceId),
    advisor: createAdvisorRepository(db, workspaceId),
    writes: createWritesRepository(db, workspaceId),
    uptime: createUptimeRepository(db, workspaceId),
    modules: createModulesRepository(db, workspaceId),
    apiKeys: createApiKeysRepository(db, workspaceId),
    alerts: createAlertsRepository(db, workspaceId),
    adAccounts: createAdAccountsRepository(db, workspaceId),
    adCampaigns: createAdCampaignsRepository(db, workspaceId),
    reports: createReportsRepository(db, workspaceId),
    reportAiSummaries: createReportAiSummariesRepository(db, workspaceId),
    reportBranding: createReportBrandingRepository(db, workspaceId),
    /** Tipos de cambio del BCE: datos públicos, sin espacio de trabajo. Solo lectura. */
    fx: createFxRatesRepository(db),
  };
}

export type WorkspaceData = ReturnType<typeof forWorkspace>;

/** Acceso a los datos de un espacio con el rol de base de datos indicado (web por defecto). */
export function getWorkspaceData(workspaceId: string, role: Exclude<DbRole, "owner"> = "web"): WorkspaceData {
  return forWorkspace(getDatabase(role), workspaceId);
}
