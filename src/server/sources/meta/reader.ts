import { z } from "zod";
import type { AdsAuth } from "../../connectors/ads/account-auth";
import { createAdsRequester, safeNextUrl } from "../../connectors/ads/ads-requester";
import { META_GRAPH_API_VERSION, META_GRAPH_HOST } from "../../connectors/ads/constants";
import type { ConnectorTransport } from "../../connectors/connector";
import { IncompleteReportError, QuotaExceededError, RequestRejectedError, TransientError, type SourceReader } from "../../connectors/source-reader";
import type { Database, WorkspaceData } from "../../db";
import { assertDayBasis, assertDayClosed, loadAdsContext, recordCampaignDay, toNumber, type CampaignDayStats } from "../ads/common";

export interface MetaReaderDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  auth: AdsAuth;
  now?: () => Date;
}

const MAX_PAGINAS = 20;
/** Por encima de este uso de cuota se deja de pedir páginas y se aplaza; por encima de 100 es un límite alcanzado. */
const UMBRAL_APLAZAR = 75;

const acciones = z.array(z.object({ value: z.union([z.string(), z.number()]) })).optional();
const pagina = z.object({
  data: z
    .array(
      z.object({
        campaign_id: z.union([z.string(), z.number()]),
        campaign_name: z.string().default(""),
        spend: z.union([z.string(), z.number()]).optional(),
        impressions: z.union([z.string(), z.number()]).optional(),
        clicks: z.union([z.string(), z.number()]).optional(),
        actions: acciones,
        action_values: acciones,
      }),
    )
    .default([]),
  paging: z.object({ next: z.string().optional() }).optional(),
});

const suma = (lista: { value: string | number }[] | undefined) => (lista ?? []).reduce((total, a) => total + toNumber(a.value), 0);

/** Mayor porcentaje de uso (0 a 100 o más) que Meta indica en `X-Business-Use-Case-Usage`; `regain` es la espera estimada en minutos. */
export function metaUsage(cabecera: string | undefined): { porcentaje: number; regain: number } {
  let porcentaje = 0;
  let regain = 0;
  try {
    const json = JSON.parse(cabecera ?? "{}") as Record<string, unknown>;
    for (const lista of Object.values(json)) {
      for (const u of Array.isArray(lista) ? (lista as Record<string, unknown>[]) : []) {
        porcentaje = Math.max(porcentaje, toNumber(u.call_count), toNumber(u.total_cputime), toNumber(u.total_time));
        regain = Math.max(regain, toNumber(u.estimated_time_to_regain_access));
      }
    }
  } catch {
    // Una cabecera ilegible no impide leer.
  }
  return { porcentaje, regain };
}

/**
 * Lector diario de Meta Ads: `act_X/insights` a nivel de campaña con un desglose por día. Las conversiones son la
 * suma de todas las acciones del informe. Si Meta indica que el uso de cuota pasa del 75 %, no se piden más páginas
 * y el día se aplaza; si pasa del 100 %, es un límite alcanzado.
 */
export function createMetaReader(deps: MetaReaderDeps): SourceReader<never> {
  const pedir = createAdsRequester({ transport: deps.transport, db: deps.db });
  const ahora = deps.now ?? (() => new Date());

  return {
    source: "meta_ads",
    module: "campanas",
    async readDay(scope, day) {
      const contexto = await loadAdsContext(deps.getData, "meta_ads", scope);
      const { timeZone, currencyCode } = contexto.account;
      assertDayBasis(contexto.dayBasis, timeZone, currencyCode);
      assertDayClosed(day, timeZone, ahora());

      const conector = { workspaceId: scope.workspaceId, siteId: scope.siteId };
      const inicio = new URL(`https://${META_GRAPH_HOST}/${META_GRAPH_API_VERSION}/${contexto.externalId}/insights`);
      inicio.searchParams.set("level", "campaign");
      inicio.searchParams.set("time_increment", "1");
      inicio.searchParams.set("time_range", JSON.stringify({ since: day, until: day }));
      inicio.searchParams.set("fields", "campaign_id,campaign_name,spend,impressions,clicks,actions,action_values");
      inicio.searchParams.set("limit", "100");

      const estadisticas: CampaignDayStats[] = [];
      let url = inicio.toString();
      let completo = false;
      for (let paginas = 0; paginas < MAX_PAGINAS; paginas += 1) {
        let uso = { porcentaje: 0, regain: 0 };
        let crudo: unknown;
        try {
          const credenciales = await deps.auth.resolve(scope.workspaceId, "meta_ads", contexto.providerAccountId);
          crudo = await pedir(conector, credenciales, { url, onHeaders: (h) => void (uso = metaUsage(Object.entries(h).find(([k]) => k.toLowerCase() === "x-business-use-case-usage")?.[1])) });
        } catch (error) {
          await deps.auth.handleFailure(scope.workspaceId, "meta_ads", contexto.providerAccountId, error);
          throw error;
        }
        const valida = pagina.safeParse(crudo);
        if (!valida.success) throw new RequestRejectedError("Meta devolvió un informe que no se puede leer.");
        for (const f of valida.data.data) {
          estadisticas.push({
            externalId: String(f.campaign_id),
            name: f.campaign_name,
            gasto: toNumber(f.spend),
            impresiones: toNumber(f.impressions),
            clics: toNumber(f.clicks),
            conversiones: suma(f.actions),
            valorConversiones: suma(f.action_values),
          });
        }
        const siguiente = valida.data.paging?.next;
        if (!siguiente) {
          completo = true;
          break;
        }
        if (uso.porcentaje > 100 || uso.regain > 0) throw new QuotaExceededError("Meta ha agotado el límite de peticiones de la cuenta.");
        if (uso.porcentaje > UMBRAL_APLAZAR) throw new TransientError(`Meta indica un uso de cuota del ${Math.round(uso.porcentaje)} %: se aplaza la lectura.`);
        url = safeNextUrl(url, siguiente);
      }
      if (!completo) throw new IncompleteReportError(`El informe de Meta tiene más de ${MAX_PAGINAS} páginas: no se guarda un día con datos parciales.`);
      return recordCampaignDay(deps.getData(scope.workspaceId), contexto.account, "meta_ads", scope.siteId, day, estadisticas, ahora());
    },
  };
}
