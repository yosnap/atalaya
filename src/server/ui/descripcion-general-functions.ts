import { createServerFn } from "@tanstack/react-start";
import { entradaDescripcionGeneral, type DescripcionGeneralUi } from "../../shared/descripcion-general";
import { compararAlcance, construirComparativa, totalCriticos } from "../seo/audit-compare";
import { peoresCwv } from "../seo/cwv-peores";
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
        rastreoNoDisponible: false,
        recuentos: { paginas: {}, enlaces: {}, imagenes: {} },
        linksTruncados: false,
        imagenesTruncadas: false,
        cwv: [],
        uptime: null,
      };
      if (!s.comun.moduloActivo) return { ...s.comun, ...vacio };

      const ahora = new Date();
      // El id del rastreo activo sale primero: así la comparativa se lee a la vez que el resto en lugar de después.
      const elegida = await s.data.crawler.ultimaAuditoria(siteId, rastreo);
      const auditId = elegida ? String(elegida.id) : null;
      const [r, elegibles, vigiladas, lecturas, intervaloAgregados, ultimas, abierto, lectura] = await Promise.all([
        s.data.crawler.resumen(siteId, rastreo),
        s.data.crawler.auditoriasConDetalle(siteId),
        s.data.uptime.listWatched(siteId),
        s.data.uptime.latestReadings(siteId),
        s.data.uptime.aggregateChecks(siteId, inicioDeRango("30d", ahora), pasoDeRango("30d")),
        s.data.uptime.recentChecks(siteId, 1),
        s.data.uptime.openIncident(siteId),
        auditId ? s.data.crawler.comparativa.leer(siteId, auditId) : Promise.resolve(null),
      ]);
      registrarParametrosCorregidos("descripcion-general.leer", bruto, { rastreo: r.auditId }, { siteId });

      const porId = new Map(lecturas.map((l) => [l.watchedUrlId, l]));
      const cwv = peoresCwv(
        vigiladas.flatMap((v) => {
          const l = porId.get(v.id);
          return l ? [{ url: v.url, lcpMs: l.lcpMs, cls: l.cls, score: l.score }] : [];
        }),
        MAX_CWV_MINIATURAS,
      );
      const agregado = resumenDeAgregados(intervaloAgregados);
      const ultima = ultimas[0] ?? null;
      const uptime = { estado: estadoDeUptime(Boolean(abierto), ultima), uptime: agregado.uptime, respuestaMs: agregado.respuestaMs };

      const rastreos = elegibles.map((a) => ({ id: a.id, finishedAt: a.finishedAt ? a.finishedAt.toISOString() : null, healthScore: a.healthScore }));
      const rastreoNoDisponible = rastreo !== undefined && r.auditId !== rastreo;
      const base = { ...s.comun, rastreos, rastreoActivo: r.auditId, cwv, uptime, rastreoNoDisponible };
      if (!r.auditId || !lectura) return { ...base, ...vacio, rastreos, rastreoActivo: null, cwv, uptime, rastreoNoDisponible };

      const sinHistorico = construirComparativa(r.auditId, lectura.anteriorId, lectura.actual, lectura.anterior);
      const activa = lectura.historico.find((p) => p.id === r.auditId);
      const previa = sinHistorico.anteriorId ? lectura.historico.find((p) => p.id === sinHistorico.anteriorId) : undefined;
      const alcanceDe = (p: typeof activa) => ({ paginas: p?.paginas ?? null, maxPaginas: p?.maxPaginas ?? null, javascript: p?.javascript ?? null });
      const alcance = previa ? compararAlcance(alcanceDe(activa), alcanceDe(previa)) : null;
      return {
        ...base,
        tieneDetalle: true,
        finishedAt: r.finishedAt ? r.finishedAt.toISOString() : null,
        healthScore: activa?.healthScore ?? null,
        paginasRastreadas: activa?.paginas ?? null,
        criticos: totalCriticos(sinHistorico.reglas),
        comparativa: { ...sinHistorico, alcance, historico: lectura.historico },
        recuentos: r.recuentos,
        linksTruncados: r.linksTruncados,
        imagenesTruncadas: r.imagenesTruncadas,
      };
    }),
  );
