import { createServerFn } from "@tanstack/react-start";
import { entradaDescripcionGeneral, type DescripcionGeneralUi } from "../../shared/descripcion-general";
import { construirComparativa, totalCriticos } from "../seo/audit-compare";
import { inicioDeRango, pasoDeRango, estadoDeUptime, resumenDeAgregados } from "../uptime/logic";
import { runUi } from "./run-ui";
import { registrarParametrosCorregidos } from "./rastreador-parametros";
import { compartidos } from "./seo-functions";
import { exigirWeb, requireSesionConAlcance } from "./session";

const MAX_CWV_MINIATURAS = 4;

/**
 * Descripción general de la web en una sola llamada: salud del rastreo elegido con su comparativa, enlaces, imágenes,
 * Core Web Vitals y disponibilidad. Todas las lecturas salen del rastreador y de las tablas de la web, sin una consulta por fila.
 * Solo para gestores (la puerta es la misma que la del resto de lecturas SEO); con el módulo apagado no se lee nada.
 */
export const getDescripcionGeneral = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<DescripcionGeneralUi>("descripcion-general.leer", {}, async () => {
      const { siteId, rastreo } = entradaDescripcionGeneral.parse(bruto);
      await exigirWeb(await requireSesionConAlcance(), siteId);
      const s = await compartidos().seccion(siteId);
      const vacio: Omit<DescripcionGeneralUi, keyof typeof s.comun> = {
        rastreos: [],
        rastreoActivo: null,
        tieneDetalle: false,
        finishedAt: null,
        healthScore: null,
        paginasRastreadas: null,
        criticos: 0,
        comparativa: null,
        recuentos: { paginas: {}, enlaces: {}, imagenes: {} },
        linksTruncados: false,
        imagenesTruncadas: false,
        cwv: [],
        uptime: null,
      };
      if (!s.comun.moduloActivo) return { ...s.comun, ...vacio };

      const ahora = new Date();
      const [r, elegibles, vigiladas, lecturas, intervaloAgregados, ultimas, abierto] = await Promise.all([
        s.data.crawler.resumen(siteId, rastreo),
        s.data.crawler.auditoriasConDetalle(siteId),
        s.data.uptime.listWatched(siteId),
        s.data.uptime.latestReadings(siteId),
        s.data.uptime.aggregateChecks(siteId, inicioDeRango("30d", ahora), pasoDeRango("30d")),
        s.data.uptime.recentChecks(siteId, 1),
        s.data.uptime.openIncident(siteId),
      ]);
      registrarParametrosCorregidos("descripcion-general.leer", bruto, { rastreo: r.auditId }, { siteId });

      const porId = new Map(lecturas.map((l) => [l.watchedUrlId, l]));
      const cwv = vigiladas
        .flatMap((v) => {
          const l = porId.get(v.id);
          return l ? [{ url: v.url, lcpMs: l.lcpMs, cls: l.cls, score: l.score }] : [];
        })
        .slice(0, MAX_CWV_MINIATURAS);
      const agregado = resumenDeAgregados(intervaloAgregados);
      const ultima = ultimas[0] ?? null;
      const uptime = { estado: estadoDeUptime(Boolean(abierto), ultima), uptime: agregado.uptime, respuestaMs: agregado.respuestaMs };

      const rastreos = elegibles.slice(0, 2).map((a) => ({ id: a.id, finishedAt: a.finishedAt ? a.finishedAt.toISOString() : null, healthScore: a.healthScore }));
      const base = { ...s.comun, rastreos, rastreoActivo: r.auditId, cwv, uptime };
      if (!r.auditId) return { ...base, ...vacio, rastreos, rastreoActivo: null, cwv, uptime };

      const lectura = await s.data.crawler.comparativa.leer(siteId, r.auditId);
      const sinHistorico = construirComparativa(r.auditId, lectura.anteriorId, lectura.actual, lectura.anterior);
      const activa = lectura.historico.find((p) => p.id === r.auditId);
      return {
        ...base,
        tieneDetalle: true,
        finishedAt: r.finishedAt ? r.finishedAt.toISOString() : null,
        healthScore: activa?.healthScore ?? null,
        paginasRastreadas: activa?.paginas ?? null,
        criticos: totalCriticos(sinHistorico.reglas),
        comparativa: { ...sinHistorico, historico: lectura.historico },
        recuentos: r.recuentos,
        linksTruncados: r.linksTruncados,
        imagenesTruncadas: r.imagenesTruncadas,
      };
    }),
  );
