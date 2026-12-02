import { z } from "zod";
import type { ConnectorTransport } from "../../connectors/connector";
import { ModuleDisabledError } from "../../connectors/connector";
import { NotFoundError, TransientError } from "../../connectors/source-reader";
import { isModuleActive, type Database, type WorkspaceData } from "../../db";
import type { MetricRowInput } from "../../db/repositories/metrics";
import { dayInZone } from "../../../shared/sync-schema";
import { GOOGLE_PUBLIC_KEY_MISSING_NOTICE, createGooglePublicRequester, isGooglePublicDataEnabled } from "../google-public/requester";
import { errorFromGoogleResponse } from "../google/errors";
import type { Logger } from "pino";

export const CRUX_SOURCE = "crux";

export const CRUX_DEVICES = [
  { formFactor: "PHONE", key: "movil" },
  { formFactor: "DESKTOP", key: "escritorio" },
] as const;

const percentil = z.object({ percentiles: z.object({ p75: z.union([z.number(), z.string()]).transform(Number).pipe(z.number().finite().nonnegative()) }) });
const registroSchema = z.object({
  record: z.object({
    metrics: z.object({
      largest_contentful_paint: percentil.optional(),
      interaction_to_next_paint: percentil.optional(),
      cumulative_layout_shift: percentil.optional(),
    }),
  }),
});

export interface CruxDeps {
  db: Database;
  getData: (workspaceId: string) => WorkspaceData;
  transport: ConnectorTransport;
  /** Clave de las APIs públicas de Google; sin ella CrUX está desactivado y no sale nada. */
  apiKey: string | undefined;
  logger: Logger;
  now?: () => Date;
}

export interface CruxResult {
  status: "ok" | "sin_clave";
  /** Aviso para el usuario cuando falta la clave. */
  notice?: string;
  written: number;
  /** Dispositivos sin datos suficientes en CrUX: se muestran como «sin datos de CrUX», nunca como cero. */
  withoutData: string[];
}

/**
 * Lectura diaria de CrUX del origen de la web (p75 de LCP, INP y CLS por móvil y escritorio). Guarda en
 * `metric_daily` con `module = seo` y `source = crux`; un origen sin datos suficientes no escribe nada.
 * Sin clave no sale ninguna petición; con `seo` apagado tampoco.
 */
export async function readCrux(deps: CruxDeps, ids: { workspaceId: string; siteId: string }): Promise<CruxResult> {
  if (!isGooglePublicDataEnabled(deps.apiKey)) return { status: "sin_clave", notice: GOOGLE_PUBLIC_KEY_MISSING_NOTICE, written: 0, withoutData: [] };
  if (!(await isModuleActive(deps.db, { ...ids, module: "seo" }))) throw new ModuleDisabledError("seo");
  const data = deps.getData(ids.workspaceId);
  const web = await data.sites.get(ids.siteId);
  if (!web) throw new NotFoundError("La web no existe en este espacio.");
  const requester = createGooglePublicRequester({ transport: deps.transport, apiKey: deps.apiKey });
  const dia = dayInZone((deps.now ?? (() => new Date()))(), "web:Europe/Madrid");
  const filas: MetricRowInput[] = [];
  const sinDatos: string[] = [];
  for (const dispositivo of CRUX_DEVICES) {
    const respuesta = await requester(ids, {
      url: "https://chromeuxreport.googleapis.com/v1/records:queryRecord",
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ origin: `https://${web.domain}`, formFactor: dispositivo.formFactor, metrics: ["largest_contentful_paint", "interaction_to_next_paint", "cumulative_layout_shift"] }),
    });
    if (respuesta.status === 404) {
      sinDatos.push(dispositivo.key);
      continue;
    }
    const fallo = errorFromGoogleResponse(respuesta.status, respuesta.body);
    if (fallo) throw fallo;
    let json: unknown;
    try {
      json = JSON.parse(respuesta.body);
    } catch {
      json = undefined;
    }
    const valido = registroSchema.safeParse(json);
    if (!valido.success) throw new TransientError("CrUX devolvió una respuesta que no se puede leer.", respuesta.status);
    const m = valido.data.record.metrics;
    const fila = (metric: string, value: number): MetricRowInput => ({ siteId: ids.siteId, module: "seo", source: CRUX_SOURCE, metric, dimensionKey: "dispositivo", dimensionValue: dispositivo.key, date: dia, value });
    const antes = filas.length;
    if (m.largest_contentful_paint) filas.push(fila("lcp_p75", m.largest_contentful_paint.percentiles.p75));
    if (m.interaction_to_next_paint) filas.push(fila("inp_p75", m.interaction_to_next_paint.percentiles.p75));
    if (m.cumulative_layout_shift) filas.push(fila("cls_p75", m.cumulative_layout_shift.percentiles.p75));
    if (filas.length === antes) sinDatos.push(dispositivo.key);
  }
  const resultado = filas.length > 0 ? await data.metrics.upsertMany(filas) : { written: 0 };
  deps.logger.info({ evento: "seo.crux", ...ids, escritas: resultado.written, sinDatos }, "Lectura de CrUX terminada");
  return { status: "ok", written: resultado.written, withoutData: sinDatos };
}
