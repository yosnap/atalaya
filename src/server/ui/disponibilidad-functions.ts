import { createServerFn } from "@tanstack/react-start";
import { ZodError } from "zod";
import { entradaWebSeo } from "../../shared/seo-ui";
import type { SeccionUi } from "../../shared/alertas-ui";
import {
  CWV_MAX_URLS,
  entradaIntervaloUptime,
  entradaPaginaVigilada,
  entradaQuitarPaginaVigilada,
  entradaUptime,
  normalizarUrlVigilada,
  UPTIME_INTERVALO_DEFECTO,
  type CuboUptimeUi,
  type ComprobacionUptimeUi,
  type IncidenteUptimeUi,
  type PaginaVigiladaUi,
  type RangoUptime,
} from "../../shared/disponibilidad";
import type { UptimeCheckRow, UptimeIncidentRow } from "../db/repositories/uptime";
import { getGoogleAccountState } from "../sources/google-public/account";
import { cubosDeAgregados, estadoDeUptime, inicioDeRango, pasoDeRango, resumenDeAgregados, type EstadoUptime } from "../uptime/logic";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { compartidos } from "./seo-functions";
import { runUi } from "./run-ui";

/** Puerta de la web a la vista: sesión, espacio y permiso antes de cualquier lectura. */
async function seccion(siteId: string) {
  await exigirWeb(await requireSesionConAlcance(), siteId);
  return compartidos().seccion(siteId);
}

async function escritura(siteId: string) {
  await exigirWeb(await requireSesionConAlcance(), siteId);
  return compartidos().escritura(siteId);
}

const comprobacionUi = (c: UptimeCheckRow): ComprobacionUptimeUi => ({ ...c, checkedAt: c.checkedAt.toISOString() });
const incidenteUi = (i: UptimeIncidentRow): IncidenteUptimeUi => ({ id: i.id, openedAt: i.openedAt.toISOString(), closedAt: i.closedAt?.toISOString() ?? null, reason: i.reason });

export type UptimeUi = SeccionUi & {
  rango: RangoUptime;
  intervaloMinutos: number;
  estado: EstadoUptime;
  uptime: number | null;
  respuestaMs: number | null;
  ultima: ComprobacionUptimeUi | null;
  cubos: CuboUptimeUi[];
  recientes: ComprobacionUptimeUi[];
  incidentes: IncidenteUptimeUi[];
};

/** Disponibilidad de la web: estado, uptime del rango, respuesta media, gráfica por cubos, comprobaciones e incidentes. */
export const getUptime = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<UptimeUi>("disponibilidad.uptime", {}, async () => {
      const q = entradaUptime.parse(bruto);
      const s = await seccion(q.siteId);
      const base = { rango: q.rango, intervaloMinutos: UPTIME_INTERVALO_DEFECTO, estado: "sin_datos" as const, uptime: null, respuestaMs: null, ultima: null, cubos: [], recientes: [], incidentes: [] };
      if (!s.comun.moduloActivo) return { ...s.comun, ...base };
      const ahora = new Date();
      const desde = inicioDeRango(q.rango, ahora);
      const [intervalo, filas, recientes, incidentes, abierto] = await Promise.all([
        s.data.uptime.getInterval(q.siteId),
        s.data.uptime.aggregateChecks(q.siteId, desde, pasoDeRango(q.rango)),
        s.data.uptime.recentChecks(q.siteId, 20),
        s.data.uptime.listIncidents(q.siteId, 20),
        s.data.uptime.openIncident(q.siteId),
      ]);
      const ultima = recientes[0] ?? null;
      const resumen = resumenDeAgregados(filas);
      return {
        ...s.comun,
        rango: q.rango,
        intervaloMinutos: intervalo,
        estado: estadoDeUptime(Boolean(abierto), ultima),
        uptime: resumen.uptime,
        respuestaMs: resumen.respuestaMs,
        ultima: ultima ? comprobacionUi(ultima) : null,
        cubos: cubosDeAgregados(filas, q.rango, ahora),
        recientes: recientes.map(comprobacionUi),
        incidentes: incidentes.map(incidenteUi),
      };
    }),
  );

/** Intervalo entre comprobaciones; el servidor rechaza lo que quede fuera de 5 a 60 minutos. */
export const guardarIntervaloUptime = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ minutos: number }>("disponibilidad.intervalo", {}, async () => {
      const q = entradaIntervaloUptime.parse(bruto);
      const { data } = await escritura(q.siteId);
      return { minutos: await data.uptime.setInterval(q.siteId, q.minutos) };
    }),
  );

export type CwvUrlsUi = SeccionUi & { claveGoogle: boolean; paginas: PaginaVigiladaUi[]; sugeridas: string[]; maximo: number };

/** Páginas vigiladas con su última lectura, y las páginas que el rastreador conoce para sugerir. */
export const getCwvUrls = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<CwvUrlsUi>("disponibilidad.cwv", {}, async () => {
      const { siteId } = entradaWebSeo.parse(bruto);
      const s = await seccion(siteId);
      const vacio = { claveGoogle: false, paginas: [], sugeridas: [], maximo: CWV_MAX_URLS };
      if (!s.comun.moduloActivo) return { ...s.comun, ...vacio };
      const [cuenta, vigiladas, lecturas, conocidas] = await Promise.all([
        getGoogleAccountState(compartidos().depsCuentaGoogle(), s.workspaceId),
        s.data.uptime.listWatched(siteId),
        s.data.uptime.latestReadings(siteId),
        s.data.uptime.crawledUrls(siteId),
      ]);
      const porId = new Map(lecturas.map((l) => [l.watchedUrlId, l]));
      const yaVigiladas = new Set(vigiladas.map((v) => v.url));
      return {
        ...s.comun,
        claveGoogle: cuenta.configurada,
        maximo: CWV_MAX_URLS,
        paginas: vigiladas.map((v) => {
          const l = porId.get(v.id);
          return { id: v.id, url: v.url, lectura: l ? { day: l.day, fcpMs: l.fcpMs, lcpMs: l.lcpMs, cls: l.cls, ttfbMs: l.ttfbMs, tbtMs: l.tbtMs, siMs: l.siMs, score: l.score } : null };
        }),
        sugeridas: conocidas.filter((u) => !yaVigiladas.has(u)),
      };
    }),
  );

export const agregarPaginaVigilada = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ id: string }>("disponibilidad.cwv-agregar", {}, async () => {
      const q = entradaPaginaVigilada.parse(bruto);
      const { data, comun } = await escritura(q.siteId);
      const normal = normalizarUrlVigilada(q.url, comun.web.domain);
      if (!normal.ok) throw new ZodError([{ code: "custom", path: ["url"], message: normal.error }]);
      const fila = await data.uptime.addWatched(q.siteId, normal.url);
      return { id: fila.id };
    }),
  );

export const quitarPaginaVigilada = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ quitada: boolean }>("disponibilidad.cwv-quitar", {}, async () => {
      const q = entradaQuitarPaginaVigilada.parse(bruto);
      const { data } = await escritura(q.siteId);
      return { quitada: await data.uptime.deactivateWatched(q.siteId, q.id) };
    }),
  );
