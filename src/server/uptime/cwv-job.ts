import { z } from "zod";
import type { PgBoss } from "pg-boss";
import { ModuleDisabledError } from "../connectors/connector";
import { ApiDisabledError, QuotaExceededError, TransientError } from "../connectors/source-reader";
import { listSitesWithWatchedUrls, type Database } from "../db";
import type { CwvReading } from "../db/repositories/uptime";
import { dayInZone } from "../../shared/sync-schema";
import { CWV_PRESUPUESTO_MS, CWV_TRABAJO_EXPIRA_S } from "../../shared/disponibilidad";
import { errorFromGoogleResponse } from "../sources/google/errors";
import { getGooglePublicKey } from "../sources/google-public/account";
import { GOOGLE_PUBLIC_KEY_MISSING_NOTICE, createGooglePublicRequester, isGooglePublicDataEnabled } from "../sources/google-public/requester";
import type { JobContext } from "../worker/jobs";

export const cargaCwvSchema = z.object({ workspaceId: z.string().trim().min(1), siteId: z.uuid(), day: z.iso.date() }).strict();
export type CargaCwv = z.infer<typeof cargaCwvSchema>;

const numero = z.object({ numericValue: z.number().finite().nonnegative().optional() }).optional();
const respuestaSchema = z.object({
  lighthouseResult: z.object({
    categories: z.object({ performance: z.object({ score: z.number().min(0).max(1).nullable().optional() }).optional() }).optional(),
    audits: z
      .object({
        "first-contentful-paint": numero,
        "largest-contentful-paint": numero,
        "cumulative-layout-shift": numero,
        "total-blocking-time": numero,
        "speed-index": numero,
        "server-response-time": numero,
      })
      .partial(),
  }),
});

const redondear = (v: number | undefined): number | null => (v === undefined ? null : Math.round(v));

/** Convierte la respuesta de PageSpeed en la lectura de una página; `null` si no trae ninguna métrica. */
export function leerRespuestaPageSpeed(cuerpo: unknown, watchedUrlId: string, day: string): CwvReading | null {
  const valido = respuestaSchema.safeParse(cuerpo);
  if (!valido.success) return null;
  const { audits, categories } = valido.data.lighthouseResult;
  const cls = audits["cumulative-layout-shift"]?.numericValue;
  const puntuacion = categories?.performance?.score;
  const lectura: CwvReading = {
    watchedUrlId,
    day,
    fcpMs: redondear(audits["first-contentful-paint"]?.numericValue),
    lcpMs: redondear(audits["largest-contentful-paint"]?.numericValue),
    cls: cls === undefined ? null : Math.round(cls * 10000) / 10000,
    ttfbMs: redondear(audits["server-response-time"]?.numericValue),
    tbtMs: redondear(audits["total-blocking-time"]?.numericValue),
    siMs: redondear(audits["speed-index"]?.numericValue),
    score: typeof puntuacion === "number" ? Math.round(puntuacion * 100) : null,
  };
  const hayAlgo = [lectura.fcpMs, lectura.lcpMs, lectura.cls, lectura.ttfbMs, lectura.tbtMs, lectura.siMs, lectura.score].some((v) => v !== null);
  return hayAlgo ? lectura : null;
}

/** Un 4xx de PageSpeed (salvo 408 y 429) o la API desactivada no se arreglan reintentando ese día. */
export function esFalloPermanente(error: unknown): boolean {
  if (error instanceof ApiDisabledError) return true;
  const status = typeof error === "object" && error !== null && "status" in error ? Number((error as { status?: unknown }).status) : NaN;
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

const causaCorta = (error: unknown): string => (error instanceof Error ? error.message : "error desconocido");

/**
 * Lectura diaria de las páginas vigiladas de una web con PageSpeed (móvil). Solo las que no tienen lectura del día,
 * con tope de `CWV_MAX_URLS` peticiones por web y día y `CWV_MAX_INTENTOS_DIA` por página (un intento fallido se guarda y
 * cuenta; un fallo permanente no se reintenta ese día). Deja de pedir páginas al agotar su presupuesto de tiempo. Sin clave de Google guardada o con el módulo apagado no sale
 * ninguna petición. Una página que falla se anota y no corta el resto; una cuota agotada sí.
 */
export async function runCwvUrls(carga: CargaCwv, contexto: JobContext, opciones: { presupuestoMs?: number; reloj?: () => number } = {}): Promise<{ medidas: number; falladas: number; pendientes: number }> {
  const reloj = opciones.reloj ?? Date.now;
  const limite = reloj() + (opciones.presupuestoMs ?? CWV_PRESUPUESTO_MS);
  const { getData, logger, db, transport } = contexto;
  const base = { evento: "cwv.urls", espacio: carga.workspaceId, siteId: carga.siteId };
  const datos = getData(carga.workspaceId);
  const pendientes = await datos.uptime.watchedPendingForDay(carga.siteId, carga.day);
  if (pendientes.length === 0) return { medidas: 0, falladas: 0, pendientes: pendientes.length };
  const apiKey = await getGooglePublicKey({ db, getData, transport }, carga.workspaceId);
  if (!isGooglePublicDataEnabled(apiKey)) {
    logger.info({ ...base, causa: "sin-clave", aviso: GOOGLE_PUBLIC_KEY_MISSING_NOTICE }, "Core Web Vitals por página omitido: falta la clave de Google");
    return { medidas: 0, falladas: 0, pendientes: pendientes.length };
  }
  const requester = createGooglePublicRequester({ transport, apiKey });
  const ids = { workspaceId: carga.workspaceId, siteId: carga.siteId };
  let medidas = 0;
  let falladas = 0;
  let sinPedir = 0;
  for (const pagina of pendientes) {
    if (reloj() >= limite) {
      sinPedir += 1;
      continue;
    }
    try {
      const consulta = new URLSearchParams({ url: pagina.url, strategy: "mobile", category: "performance" });
      const respuesta = await requester(ids, { url: `https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed?${consulta.toString()}`, method: "GET" });
      const fallo = errorFromGoogleResponse(respuesta.status, respuesta.body);
      if (fallo) throw fallo;
      let json: unknown;
      try {
        json = JSON.parse(respuesta.body);
      } catch {
        json = undefined;
      }
      const lectura = leerRespuestaPageSpeed(json, pagina.id, carga.day);
      if (!lectura) throw new TransientError("PageSpeed devolvió una respuesta sin métricas legibles.", respuesta.status);
      await datos.uptime.upsertReading(carga.siteId, lectura);
      medidas += 1;
    } catch (error) {
      if (error instanceof ModuleDisabledError) throw error;
      if (error instanceof QuotaExceededError) {
        // La petición salió: cuenta como intento del día aunque el resto de la pasada se corte.
        await datos.uptime.recordReadingFailure(carga.siteId, pagina.id, carga.day, causaCorta(error), false);
        throw error;
      }
      falladas += 1;
      await datos.uptime.recordReadingFailure(carga.siteId, pagina.id, carga.day, causaCorta(error), esFalloPermanente(error));
      logger.warn({ ...base, url: pagina.url, err: error }, "No se pudo medir una página vigilada con PageSpeed");
    }
  }
  if (sinPedir > 0) logger.info({ ...base, sinPedir }, "Core Web Vitals por página: presupuesto de tiempo agotado, el resto queda para la siguiente pasada");
  logger.info({ ...base, medidas, falladas }, "Core Web Vitals por página terminado");
  return { medidas, falladas, pendientes: sinPedir };
}

/** Encola la lectura de las webs con páginas vigiladas pendientes hoy. Reintenta cada 10 minutos hasta que haya lectura. */
export async function enqueueCwvDue(boss: PgBoss, db: Database, cola: string, ahora: Date, registrar: (e: unknown, c: { siteId: string }) => void): Promise<number> {
  const dia = dayInZone(ahora, "web:Europe/Madrid");
  const pendientes = await listSitesWithWatchedUrls(db, dia);
  for (const p of pendientes) {
    try {
      await boss.send(cola, cargaCwvSchema.parse({ ...p, day: dia }), { retryLimit: 1, retryDelay: 60, expireInSeconds: CWV_TRABAJO_EXPIRA_S, singletonSeconds: 600, singletonKey: `${p.workspaceId}:${p.siteId}:${dia}` });
    } catch (error) {
      registrar(error, { siteId: p.siteId });
    }
  }
  return pendientes.length;
}
