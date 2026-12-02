import { z } from "zod";
import type { AdsAuth } from "../../connectors/ads/account-auth";
import { campaignReportQuery, CUSTOMER_INFO_QUERY } from "../../connectors/ads/gaql";
import { GOOGLE_ADS_API_VERSION, GOOGLE_ADS_HOST } from "../../connectors/ads/constants";
import { createAdsRequester } from "../../connectors/ads/ads-requester";
import type { ConnectorTransport } from "../../connectors/connector";
import { RequestRejectedError, type SourceReader } from "../../connectors/source-reader";
import type { Database, WorkspaceData } from "../../db";
import type { AdCampaignStatus } from "../../../shared/campaigns";
import { assertDayBasis, assertDayClosed, loadAdsContext, microsToDecimal, recordCampaignDay, toNumber, type CampaignDayStats } from "../ads/common";

export interface GoogleAdsReaderDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  auth: AdsAuth;
  now?: () => Date;
}

const bloques = z.array(
  z.object({
    results: z
      .array(
        z.object({
          campaign: z.object({ id: z.union([z.string(), z.number()]), name: z.string().default(""), status: z.string().optional() }).optional(),
          metrics: z
            .object({
              costMicros: z.union([z.string(), z.number()]).optional(),
              impressions: z.union([z.string(), z.number()]).optional(),
              clicks: z.union([z.string(), z.number()]).optional(),
              conversions: z.number().optional(),
              conversionsValue: z.number().optional(),
            })
            .optional(),
          customer: z.object({ currencyCode: z.string(), timeZone: z.string() }).optional(),
        }),
      )
      .default([]),
  }),
);

const ESTADOS: Record<string, AdCampaignStatus> = { ENABLED: "activa", PAUSED: "pausada", REMOVED: "terminada" };

/**
 * Lector diario de Google Ads: el informe de campañas del día de la cuenta (su zona horaria). Solo lee con GAQL de
 * solo lectura. Un día sin campañas con actividad no devuelve filas. El día en curso se aplaza.
 */
export function createGoogleAdsReader(deps: GoogleAdsReaderDeps): SourceReader<never> {
  const pedir = createAdsRequester({ transport: deps.transport, db: deps.db });
  const ahora = deps.now ?? (() => new Date());

  return {
    source: "google_ads",
    module: "campanas",
    async readDay(scope, day) {
      const contexto = await loadAdsContext(deps.getData, "google_ads", scope);
      const conector = { workspaceId: scope.workspaceId, siteId: scope.siteId };
      const url = `https://${GOOGLE_ADS_HOST}/${GOOGLE_ADS_API_VERSION}/customers/${contexto.externalId}/googleAds:searchStream`;
      const consultar = async (query: string) => {
        const credenciales = await deps.auth.resolve(scope.workspaceId, "google_ads", contexto.providerAccountId, { loginCustomerId: contexto.account.loginCustomerId });
        try {
          const crudo = await pedir(conector, credenciales, { url, body: JSON.stringify({ query }) });
          const valido = bloques.safeParse(crudo);
          if (!valido.success) throw new RequestRejectedError("Google Ads devolvió un informe que no se puede leer.");
          return valido.data.flatMap((b) => b.results);
        } catch (error) {
          await deps.auth.handleFailure(scope.workspaceId, "google_ads", contexto.providerAccountId, error);
          throw error;
        }
      };

      const cliente = (await consultar(CUSTOMER_INFO_QUERY))[0]?.customer;
      if (!cliente) throw new RequestRejectedError("Google Ads no indicó la moneda ni la zona de la cuenta.");
      assertDayBasis(contexto.dayBasis, cliente.timeZone, cliente.currencyCode);
      assertDayClosed(day, cliente.timeZone, ahora());

      const estadisticas: CampaignDayStats[] = [];
      for (const r of await consultar(campaignReportQuery(day, day))) {
        if (!r.campaign) continue;
        const m = r.metrics;
        estadisticas.push({
          externalId: String(r.campaign.id),
          name: r.campaign.name,
          status: ESTADOS[r.campaign.status ?? ""] ?? "otra",
          gasto: microsToDecimal(String(m?.costMicros ?? "0")),
          impresiones: toNumber(m?.impressions),
          clics: toNumber(m?.clicks),
          conversiones: toNumber(m?.conversions),
          valorConversiones: toNumber(m?.conversionsValue),
        });
      }
      return recordCampaignDay(deps.getData(scope.workspaceId), contexto.account, "google_ads", scope.siteId, day, estadisticas, ahora());
    },
  };
}
