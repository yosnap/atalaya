import { createServerFn } from "@tanstack/react-start";
import { SiteNotFoundError } from "../db";
import { getSiteFreshness } from "../sync/freshness";
import { construirDesgloses, construirSeries, entradaAnaliticasSchema, FUENTE_INTERNA, rangosDePeriodo, type FilaMetrica } from "../../shared/analiticas";
import { addDays, dayInZone, zoneOfDayBasis } from "../../shared/sync-schema";
import type { AnaliticasUi, FuenteFichaUi } from "../../shared/ui-contract";
import { runUi } from "./run-ui";
import { requireSesionDePanel } from "./session";

const ZONA = "web:Europe/Madrid";
const METRICAS = new Set(["ga4", "search_console", "cloudflare", "clarity"]);

/**
 * Analíticas de una web: series diarias, desgloses y anotaciones de una fuente y un periodo, solo con filas
 * leídas de verdad. Una conexión revocada o en error no aporta cifras; una fuente que falla o va atrasada
 * lo dice en su estado de frescura.
 */
export const getAnaliticasWeb = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entradaAnaliticasSchema.parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<AnaliticasUi>("analiticas.leer", { siteId: entrada.siteId, periodo: entrada.periodo, fuente: entrada.fuente }, async () => {
      const { data } = await requireSesionDePanel();
      const web = await data.sites.get(entrada.siteId);
      if (!web) throw new SiteNotFoundError();
      const ahora = new Date();
      const hasta = addDays(dayInZone(ahora, ZONA), -1);
      const rango = rangosDePeriodo(hasta, entrada.periodo);
      const comparando = entrada.comparar === "si";
      const interna = FUENTE_INTERNA[entrada.fuente];

      const [conexiones, frescura, moduloActivo, anotaciones] = await Promise.all([
        data.connections.list(web.id),
        getSiteFreshness(data, web.id, ahora),
        data.modules.isActive("analiticas", web.id),
        data.alerts.annotations.list(web.id, { from: rango.desde, to: rango.hasta }),
      ]);
      const fuentes: FuenteFichaUi[] = conexiones
        .filter((c) => METRICAS.has(c.source))
        .map((c) => ({
          connectionId: c.id,
          source: c.source,
          label: c.resourceLabel,
          estado: frescura[c.source]?.estado ?? "sin_datos",
          ultimoDia: frescura[c.source]?.ultimoDia ?? null,
          ultimaLecturaOk: frescura[c.source]?.ultimaLecturaOk?.toISOString() ?? null,
        }));
      const conexion = conexiones.find((c) => c.source === interna);
      const base = {
        web: { id: web.id, name: web.name, domain: web.domain },
        periodo: entrada.periodo,
        fuente: entrada.fuente,
        desde: rango.desde,
        hasta: rango.hasta,
        comparando,
        fuentes,
        moduloActivo,
        anotaciones: anotaciones.map((a) => ({ dia: a.date, texto: a.text })),
      };
      const ficha = fuentes.find((f) => f.source === interna);
      const conexionUi = conexion && ficha ? { ...ficha, baseDia: zoneOfDayBasis(conexion.dayBasis), conectada: conexion.status === "active" } : null;
      // Sin conexión activa o con el módulo apagado no se lee ninguna cifra: lo guardado no se presenta como actual.
      if (!conexion || conexion.status !== "active" || !moduloActivo) return { ...base, conexion: conexionUi, series: [], desgloses: [] };

      const lectura = await data.metrics.query({
        siteId: web.id,
        module: "analiticas",
        source: interna,
        from: comparando ? rango.anteriorDesde : rango.desde,
        to: rango.hasta,
      });
      const filas: FilaMetrica[] = lectura.rows.map((f) => ({ metric: f.metric, dimensionKey: f.dimensionKey, dimensionValue: f.dimensionValue, date: f.date, value: f.value }));
      return {
        ...base,
        conexion: conexionUi,
        series: construirSeries(filas, interna, entrada.periodo, rango.hasta, comparando),
        desgloses: construirDesgloses(filas, interna, rango.desde, rango.hasta),
      };
    }),
  );
