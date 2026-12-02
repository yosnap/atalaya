import { z } from "zod";
import type { AdsAuth } from "../../connectors/ads/account-auth";
import { createAdsRequester } from "../../connectors/ads/ads-requester";
import { TIKTOK_API_VERSION, TIKTOK_HOST, TIKTOK_REPORT_PAGE_SIZE } from "../../connectors/ads/constants";
import type { ConnectorTransport } from "../../connectors/connector";
import { IncompleteReportError, RequestRejectedError, type SourceReader } from "../../connectors/source-reader";
import type { Database, WorkspaceData } from "../../db";
import { assertDayBasis, assertDayClosed, loadAdsContext, recordCampaignDay, toNumber, type CampaignDayStats } from "../ads/common";

export interface TikTokReaderDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  auth: AdsAuth;
  now?: () => Date;
}

const MAX_PAGINAS = 50;
const num = z.union([z.string(), z.number()]).optional();
const informe = z.object({
  code: z.literal(0),
  data: z.object({
    list: z
      .array(
        z.object({
          dimensions: z.object({ campaign_id: z.union([z.string(), z.number()]), stat_time_day: z.string().optional() }),
          metrics: z.object({ campaign_name: z.string().optional(), spend: num, impressions: num, clicks: num, conversion: num }).default({}),
        }),
      )
      .default([]),
    page_info: z.object({ total_page: z.number().optional() }).optional(),
  }),
});

/**
 * Lector diario de TikTok Ads: informe integrado básico a nivel de campaña (`AUCTION_CAMPAIGN`) de un día de la
 * cuenta. El valor de las conversiones no se pide: no hay una métrica verificada, así que no se escribe esa fila.
 * Los errores de TikTok llegan con HTTP 200 y un `code` distinto de 0; el conector los traduce a errores tipados.
 */
export function createTikTokReader(deps: TikTokReaderDeps): SourceReader<never> {
  const pedir = createAdsRequester({ transport: deps.transport, db: deps.db });
  const ahora = deps.now ?? (() => new Date());

  return {
    source: "tiktok_ads",
    module: "campanas",
    async readDay(scope, day) {
      const contexto = await loadAdsContext(deps.getData, "tiktok_ads", scope);
      const { timeZone, currencyCode } = contexto.account;
      assertDayBasis(contexto.dayBasis, timeZone, currencyCode);
      assertDayClosed(day, timeZone, ahora());

      const conector = { workspaceId: scope.workspaceId, siteId: scope.siteId };
      const estadisticas: CampaignDayStats[] = [];
      let completo = false;
      for (let pagina = 1; pagina <= MAX_PAGINAS; pagina += 1) {
        const url = new URL(`https://${TIKTOK_HOST}/open_api/${TIKTOK_API_VERSION}/report/integrated/get/`);
        url.searchParams.set("advertiser_id", contexto.externalId);
        url.searchParams.set("report_type", "BASIC");
        url.searchParams.set("data_level", "AUCTION_CAMPAIGN");
        url.searchParams.set("dimensions", JSON.stringify(["campaign_id", "stat_time_day"]));
        url.searchParams.set("metrics", JSON.stringify(["campaign_name", "spend", "impressions", "clicks", "conversion"]));
        url.searchParams.set("start_date", day);
        url.searchParams.set("end_date", day);
        url.searchParams.set("page", String(pagina));
        url.searchParams.set("page_size", String(TIKTOK_REPORT_PAGE_SIZE));
        let crudo: unknown;
        try {
          const credenciales = await deps.auth.resolve(scope.workspaceId, "tiktok_ads", contexto.providerAccountId);
          crudo = await pedir(conector, credenciales, { url: url.toString() });
        } catch (error) {
          await deps.auth.handleFailure(scope.workspaceId, "tiktok_ads", contexto.providerAccountId, error);
          throw error;
        }
        const valida = informe.safeParse(crudo);
        if (!valida.success) throw new RequestRejectedError("TikTok devolvió un informe que no se puede leer.");
        for (const f of valida.data.data.list) {
          // Una fila de otro día no entra: el motor reemplaza el día pedido entero.
          if (f.dimensions.stat_time_day && f.dimensions.stat_time_day.slice(0, 10) !== day) continue;
          const id = String(f.dimensions.campaign_id);
          estadisticas.push({
            externalId: id,
            name: f.metrics.campaign_name || `Campaña ${id}`,
            gasto: toNumber(f.metrics.spend),
            impresiones: toNumber(f.metrics.impressions),
            clics: toNumber(f.metrics.clicks),
            conversiones: toNumber(f.metrics.conversion),
          });
        }
        if (pagina >= (valida.data.data.page_info?.total_page ?? 1)) {
          completo = true;
          break;
        }
      }
      if (!completo) throw new IncompleteReportError(`El informe de TikTok tiene más de ${MAX_PAGINAS} páginas: no se guarda un día con datos parciales.`);
      return recordCampaignDay(deps.getData(scope.workspaceId), contexto.account, "tiktok_ads", scope.siteId, day, estadisticas, ahora());
    },
  };
}
