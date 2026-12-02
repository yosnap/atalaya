import { addDays, dayInZone, MAX_RANGE_DAYS } from "../../../shared/sync-schema";
import type { WorkspaceData } from "../../db";
import { GSC_DELAY_DAYS } from "./queries";

/** Historia que se rellena al activar SEO en una web. */
export const SEO_BACKFILL_MONTHS = 16;

/**
 * Rangos del relleno de Search Console al activar `seo`: de hace 16 meses al último día ya cerrado. Cada
 * rango cabe en el tope de una solicitud; el trabajador los trocea en bloques reanudables de 5 días.
 */
export function seoBackfillRanges(ahora: Date): { rangeFrom: string; rangeTo: string }[] {
  const hoy = dayInZone(ahora, "gsc:PT");
  const inicio = new Date(`${hoy}T00:00:00Z`);
  inicio.setUTCMonth(inicio.getUTCMonth() - SEO_BACKFILL_MONTHS);
  const desde = inicio.toISOString().slice(0, 10);
  const hasta = addDays(hoy, -(GSC_DELAY_DAYS + 1));
  const medio = addDays(desde, MAX_RANGE_DAYS - 1);
  return medio >= hasta ? [{ rangeFrom: desde, rangeTo: hasta }] : [{ rangeFrom: desde, rangeTo: medio }, { rangeFrom: addDays(medio, 1), rangeTo: hasta }];
}

/**
 * Pide el relleno de 16 meses de Search Console para una web (lado web: solo inserta solicitudes).
 * Con `seo` apagado no pide nada. Devuelve cuántas solicitudes creó.
 */
export async function requestSeoBackfill(data: WorkspaceData, siteId: string, ahora = new Date()): Promise<number> {
  if (!(await data.modules.isActive("seo"))) return 0;
  const conexion = (await data.connections.list(siteId)).find((c) => c.source === "search_console" && c.status === "active");
  if (!conexion) return 0;
  const rangos = seoBackfillRanges(ahora);
  for (const range of rangos) await data.syncRequests.create({ siteId, source: "search_console", kind: "relleno", range });
  return rangos.length;
}
