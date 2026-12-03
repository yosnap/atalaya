import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { WorkspaceData } from "../db";
import { getGoogleDeps } from "../oauth/runtime";
import { getSiteFreshness, type FreshnessState } from "../sync/freshness";
import { addDays, dayInZone } from "../../shared/sync-schema";
import { connectionSourceSchema } from "../../shared/connection-sources";
import { esGestorDeEspacio } from "../../shared/roles";
import type { ConexionesUi, EstadoWebUi, FichaWebUi, KpiUi } from "../../shared/ui-contract";
import { runUi } from "./run-ui";
import { requireSesionDePanel } from "./session";
import { ConexionPermissionError } from "./ui-errors";
import { SiteNotFoundError } from "../db";

const entradaWeb = z.object({ siteId: z.uuid() });
const ZONA = "web:Europe/Madrid";
const aIso = (fecha: Date | null): string | null => (fecha ? fecha.toISOString() : null);

/** Métricas de la ficha: totales diarios que se pueden sumar. */
const KPIS = [
  { source: "ga4", metric: "sesiones", nombre: "Sesiones" },
  { source: "ga4", metric: "eventos_clave", nombre: "Eventos clave" },
  { source: "search_console", metric: "clics", nombre: "Clics en búsqueda" },
  { source: "search_console", metric: "impresiones", nombre: "Impresiones en búsqueda" },
  { source: "cloudflare", metric: "peticiones", nombre: "Peticiones" },
  { source: "clarity", metric: "sesiones", nombre: "Sesiones grabadas" },
] as const;

const PESO: Record<FreshnessState, number> = { al_dia: 0, sin_datos: 1, desfasado: 2, error: 3, desconectada: 4 };

/** Peor estado entre las fuentes de métricas de una web; GTM no escribe métricas y no cuenta. */
export function estadoDeWeb(estados: FreshnessState[]): EstadoWebUi {
  if (estados.length === 0) return "sin_fuentes";
  return estados.reduce((peor, e) => (PESO[e] > PESO[peor] ? e : peor));
}

async function webDelEspacio(data: WorkspaceData, siteId: string) {
  const web = await data.sites.get(siteId);
  if (!web) throw new SiteNotFoundError();
  return { id: web.id, name: web.name, domain: web.domain };
}

/** Ficha de una web: KPIs de los últimos 30 días, frescura por fuente y alertas abiertas. Sin cifras sin lectura. */
export const getFichaWeb = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entradaWeb.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<FichaWebUi>("ficha.leer", { siteId: entrada.siteId }, async () => {
      const sesion = await requireSesionDePanel();
      const { data } = sesion;
      const web = await webDelEspacio(data, entrada.siteId);
      const ahora = new Date();
      const hasta = addDays(dayInZone(ahora, ZONA), -1);
      const desde = addDays(hasta, -29);
      const [conexiones, frescura, alertas] = await Promise.all([
        data.connections.list(web.id),
        getSiteFreshness(data, web.id, ahora),
        data.alerts.events.list(web.id, { state: "abierta", limit: 20 }),
      ]);
      const fuentes = conexiones.map((c) => ({
        connectionId: c.id,
        source: c.source,
        label: c.resourceLabel,
        estado: frescura[c.source]?.estado ?? ("sin_datos" as const),
        ultimoDia: frescura[c.source]?.ultimoDia ?? null,
        ultimaLecturaOk: aIso(frescura[c.source]?.ultimaLecturaOk ?? null),
      }));

      const kpis: KpiUi[] = [];
      for (const conexion of conexiones.filter((c) => c.status === "active" && KPIS.some((k) => k.source === c.source))) {
        const lectura = await data.metrics.query({ siteId: web.id, module: "analiticas", from: desde, to: hasta, source: conexion.source });
        if (!lectura.moduleActive) continue;
        for (const kpi of KPIS.filter((k) => k.source === conexion.source)) {
          const filas = lectura.rows.filter((f) => f.metric === kpi.metric && f.dimensionKey === "");
          if (filas.length === 0) continue;
          kpis.push({
            id: `${kpi.source}.${kpi.metric}`,
            source: kpi.source,
            nombre: kpi.nombre,
            valor: filas.reduce((suma, f) => suma + f.value, 0),
            baseDia: conexion.dayBasis ?? "UTC",
          });
        }
      }
      return {
        web,
        desde,
        hasta,
        fuentes,
        kpis,
        alertas: alertas.map((a) => ({ id: a.id, code: a.code, createdAt: a.createdAt.toISOString(), seen: a.seenAt !== null })),
        puedeGestionar: esGestorDeEspacio(sesion.role),
      };
    }),
  );

/** Conexiones de una web y cuentas de Google del espacio, sin credenciales de ningún tipo. */
export const getConexionesWeb = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entradaWeb.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<ConexionesUi>("conexiones.leer", { siteId: entrada.siteId }, async () => {
      const sesion = await requireSesionDePanel();
      const { data } = sesion;
      const web = await webDelEspacio(data, entrada.siteId);
      const [conexiones, cuentas] = await Promise.all([data.connections.list(web.id), data.providerAccounts.list("google")]);
      return {
        web,
        conexiones: conexiones.map((c) => ({
          id: c.id,
          source: c.source,
          status: c.status,
          label: c.resourceLabel,
          providerAccountId: c.providerAccountId,
          lastErrorCode: c.lastErrorCode,
          lastOkAt: aIso(c.lastOkAt),
        })),
        cuentasGoogle: cuentas.map((c) => ({ id: c.id, label: c.label, email: c.accountEmail, status: c.status })),
        googleConfigurado: getGoogleDeps().oauth.config !== undefined,
        puedeGestionar: esGestorDeEspacio(sesion.role),
      };
    }),
  );

/** «Comprobar ahora»: pide al trabajador una lectura a demanda de cada fuente de métricas activa. */
export const comprobarAhora = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entradaWeb.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<{ solicitadas: number }>("conexiones.comprobar-ahora", { siteId: entrada.siteId }, async () => {
      const sesion = await requireSesionDePanel();
      if (!esGestorDeEspacio(sesion.role)) throw new ConexionPermissionError();
      const web = await webDelEspacio(sesion.data, entrada.siteId);
      const conexiones = await sesion.data.connections.list(web.id);
      const activas = conexiones.filter((c) => c.status === "active" && c.source !== "gtm").map((c) => ({ ...c, source: connectionSourceSchema.parse(c.source) }));
      for (const c of activas) await sesion.data.syncRequests.create({ siteId: web.id, source: c.source, kind: "demanda" });
      return { solicitadas: activas.length };
    }),
  );
