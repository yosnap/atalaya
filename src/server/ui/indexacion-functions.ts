import { createServerFn } from "@tanstack/react-start";
import { entradaWebSeo } from "../../shared/seo-ui";
import { SiteNotFoundError } from "../db";
import { entradaInspeccionarUrl, exigirUrlDeLaWeb, INSPECCIONES_PENDIENTES_MAX, type EstadoUrlIndexacion, type FilaIndexacionUi, type IndexacionUi } from "../../shared/indexacion-ui";
import type { SeccionUi } from "../../shared/alertas-ui";
import { INSPECTION_DAILY_LIMIT, INSPECTION_SOURCE } from "../sources/search-console/inspection";
import { INSPECCION_INTENTOS_MAX } from "../db/repositories/seo-index-status";
import { INSPECCION_PEDIR_USER_LIMITS } from "../http/rate-limiter";
import { construirFilasRangos } from "../seo/ranks-view";
import { ranksView, seoRange } from "../seo/read-model";
import { runUi } from "./run-ui";
import { compartidos } from "./seo-functions";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { InspeccionesPendientesError, LimitePeticionesError } from "./ui-errors";

const URLS_MAX = 500;

async function seccion(siteId: string) {
  await exigirWeb(await requireSesionConAlcance(), siteId);
  return compartidos().seccion(siteId);
}
async function escritura(siteId: string) {
  await exigirWeb(await requireSesionConAlcance(), siteId);
  return compartidos().escritura(siteId);
}

const VACIO: IndexacionUi = { filas: [], truncado: false, usadasHoy: 0, limiteDiario: INSPECTION_DAILY_LIMIT, pendientes: 0, pendientesMax: INSPECCIONES_PENDIENTES_MAX };

/** Estado de indexación por URL: lo inspeccionado, lo pedido y lo que sale de problemas abiertos y de posiciones. */
export const getIndexacion = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<SeccionUi & IndexacionUi>("indexacion.estado", {}, async () => {
      const { siteId } = entradaWebSeo.parse(bruto);
      const s = await seccion(siteId);
      if (!s.comun.moduloActivo) return { ...s.comun, ...VACIO };
      const { data } = s;
      const ahora = new Date();
      const dia = compartidos().fechaMadrid(ahora);
      const [estados, abiertas, vista, activas, contador, pendientes] = await Promise.all([
        data.seoIndexStatus.list(siteId, URLS_MAX),
        data.seoIssues.openUrls(siteId, URLS_MAX),
        ranksView(data, siteId, seoRange({}, ahora, 90), ahora),
        data.seo.listKeywords(siteId),
        data.metrics.query({ siteId, module: "seo", source: INSPECTION_SOURCE, metric: "inspecciones_dia", from: dia, to: dia }),
        data.seoIndexStatus.countRequested(siteId),
      ]);
      const filasRango = construirFilasRangos(
        activas.filter((k) => k.active),
        vista.rows.map((r) => ({ keywordId: r.keywordId, date: r.date, position: r.position, url: r.datosExternos.url, serpFeatures: r.serpFeatures })),
      );
      const palabrasPorUrl = new Map<string, Set<string>>();
      for (const f of filasRango) {
        if (!f.url) continue;
        const lista = palabrasPorUrl.get(f.url) ?? new Set<string>();
        lista.add(f.keyword);
        palabrasPorUrl.set(f.url, lista);
      }
      const porUrl = new Map(estados.map((e) => [e.url, e]));
      const urls = [...new Set([...estados.map((e) => e.url), ...abiertas, ...palabrasPorUrl.keys()])].sort((a, b) => a.localeCompare(b));
      const filas: FilaIndexacionUi[] = urls.slice(0, URLS_MAX).map((url) => {
        const e = porUrl.get(url);
        const agotada = !!e && !e.requestedAt && e.attempts >= INSPECCION_INTENTOS_MAX && !!e.lastError;
        const estado: EstadoUrlIndexacion = e?.requestedAt ? "pendiente" : agotada ? "fallida" : !e || !e.inspectedAt ? "sin-inspeccionar" : e.indexed ? "indexada" : "no-indexada";
        return { url, estado, cobertura: e?.coverageState ?? null, error: agotada ? e.lastError : null, palabras: [...(palabrasPorUrl.get(url) ?? [])].sort((a, b) => a.localeCompare(b, "es")), inspeccionadaEn: e?.inspectedAt ? compartidos().fechaMadrid(e.inspectedAt) : null };
      });
      return { ...s.comun, filas, truncado: urls.length > URLS_MAX, usadasHoy: contador.rows[0]?.value ?? 0, limiteDiario: INSPECTION_DAILY_LIMIT, pendientes, pendientesMax: INSPECCIONES_PENDIENTES_MAX };
    }),
  );

/**
 * Pide inspeccionar una URL. No llama a Google desde la web: deja la petición marcada y el trabajador la atiende en su
 * siguiente pasada, dentro de la cuota diaria compartida con la auditoría. Solo con permiso de escritura y módulo activo.
 */
export const solicitarInspeccion = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ nueva: boolean }>("indexacion.solicitar", {}, async () => {
      const q = entradaInspeccionarUrl.parse(bruto);
      const { data, userId } = await escritura(q.siteId);
      const web = await data.sites.get(q.siteId);
      if (!web) throw new SiteNotFoundError();
      // Solo URLs de la propia web: la cuota de Google es de la propiedad y no se gasta con direcciones ajenas.
      exigirUrlDeLaWeb(q.url, web.domain);
      const decision = await compartidos().limiterDeCuentasGoogle().consume(`indexacion-pedir:usuario:${userId}`, INSPECCION_PEDIR_USER_LIMITS);
      if (!decision.ok) throw new LimitePeticionesError(decision.retryAfterSeconds);
      if ((await data.seoIndexStatus.countRequested(q.siteId)) >= INSPECCIONES_PENDIENTES_MAX) throw new InspeccionesPendientesError(INSPECCIONES_PENDIENTES_MAX);
      return { nueva: await data.seoIndexStatus.requestInspection(q.siteId, q.url, new Date()) };
    }),
  );
