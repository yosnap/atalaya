import { createServerFn } from "@tanstack/react-start";
import { SEO_MAX_COMPETITORS, normalizeDomain } from "../../shared/seo";
import type { SeccionUi } from "../../shared/alertas-ui";
import { entradaBacklinks, entradaCompetidor, entradaCompetidorCambio, entradaWebSeo } from "../../shared/seo-ui";
import { competitorsView, type CompetidoresVista } from "../seo/competitors-view";
import { compartidos } from "./seo-functions";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { runUi } from "./run-ui";
import { CompetidorNoEncontradoError, CompetidorPropioError } from "./ui-errors";

async function seccion(siteId: string) {
  await exigirWeb(await requireSesionConAlcance(), siteId);
  return compartidos().seccion(siteId);
}
async function escritura(siteId: string) {
  await exigirWeb(await requireSesionConAlcance(), siteId);
  return compartidos().escritura(siteId);
}
/** Lectura con el módulo apagado: sin datos y sin leer nada; la pantalla avisa. */
async function lectura<T>(siteId: string, vacio: T, leer: (s: Awaited<ReturnType<typeof seccion>>) => Promise<T>): Promise<SeccionUi & T> {
  const s = await seccion(siteId);
  return { ...s.comun, ...(s.comun.moduloActivo ? await leer(s) : vacio) };
}

export type CompetidoresSeoUi = SeccionUi & CompetidoresVista & { maximo: number };

/** Competidores de la web y la comparación con su última lectura semanal guardada. Solo lee la base de datos. */
export const getSeoCompetidores = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<CompetidoresSeoUi>("seo.competidores", {}, async () => {
      const { siteId } = entradaWebSeo.parse(bruto);
      const vacio: Omit<CompetidoresSeoUi, keyof SeccionUi> = { competidores: [], oportunidades: [], ventajas: [], maximo: SEO_MAX_COMPETITORS };
      return lectura(siteId, vacio, async (s) => ({ ...(await competitorsView(s.data, siteId)), maximo: SEO_MAX_COMPETITORS }));
    }),
  );

/** Añade un competidor. No gasta nada: la primera lectura la hace el trabajador el lunes siguiente. */
export const anadirCompetidor = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ estado: "añadido" | "reactivado" | "duplicado"; domain: string }>("seo.competidor-anadir", {}, async () => {
      const q = entradaCompetidor.parse(bruto);
      const { data } = await escritura(q.siteId);
      const domain = normalizeDomain(q.domain)!;
      const web = await data.sites.get(q.siteId);
      if (web && normalizeDomain(web.domain) === domain) throw new CompetidorPropioError();
      const r = await data.seoCompetitors.add(q.siteId, domain);
      return { estado: r.estado, domain };
    }),
  );

/** Desactiva o reactiva un competidor; nunca lo borra, así su histórico se conserva. */
export const cambiarCompetidor = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ active: boolean }>("seo.competidor-cambiar", {}, async () => {
      const q = entradaCompetidorCambio.parse(bruto);
      const { data } = await escritura(q.siteId);
      const fila = await data.seoCompetitors.setActive(q.siteId, q.competitorId, q.active);
      if (fila === null) throw new CompetidorNoEncontradoError();
      return { active: fila.active };
    }),
  );

export interface LecturaBacklinksUi {
  mes: string;
  target: string;
  backlinks: number;
  referringDomains: number;
  referringPages: number | null;
  brokenBacklinks: number | null;
  rank: number | null;
  /** Falso si la lista de dominios no se pudo obtener en esa lectura. */
  dominiosCompletos: boolean;
  leidoEn: string;
}

export type BacklinksSeoUi = SeccionUi & {
  lectura: LecturaBacklinksUi | null;
  anterior: LecturaBacklinksUi | null;
  meses: string[];
  dominios: Array<{ domain: string; rank: number | null; backlinks: number; spamScore: number | null; firstSeen: string | null }>;
};

const aLecturaUi = (s: { month: string; target: string; backlinks: number; referringDomains: number; referringPages: number | null; brokenBacklinks: number | null; rank: number | null; domainsComplete: boolean; checkedAt: Date }): LecturaBacklinksUi => ({
  mes: s.month.slice(0, 7),
  target: s.target,
  backlinks: s.backlinks,
  referringDomains: s.referringDomains,
  referringPages: s.referringPages,
  brokenBacklinks: s.brokenBacklinks,
  rank: s.rank,
  dominiosCompletos: s.domainsComplete,
  leidoEn: s.checkedAt.toISOString(),
});

/** Última lectura mensual de backlinks (o la del mes pedido), la anterior para comparar y sus dominios. Solo panel. */
export const getSeoBacklinks = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<BacklinksSeoUi>("seo.backlinks", {}, async () => {
      const q = entradaBacklinks.parse(bruto);
      const vacio: Omit<BacklinksSeoUi, keyof SeccionUi> = { lectura: null, anterior: null, meses: [], dominios: [] };
      return lectura(q.siteId, vacio, async (s) => {
        const historia = await s.data.seoBacklinks.history(q.siteId, 24);
        const indice = q.mes ? historia.findIndex((h) => h.month.startsWith(q.mes!)) : 0;
        const actual = indice >= 0 ? historia[indice] : undefined;
        if (!actual) return { lectura: null, anterior: null, meses: historia.map((h) => h.month.slice(0, 7)), dominios: [] };
        const dominios = await s.data.seoBacklinks.domains(q.siteId, actual.id);
        const previa = historia[indice + 1];
        return {
          lectura: aLecturaUi(actual),
          anterior: previa ? aLecturaUi(previa) : null,
          meses: historia.map((h) => h.month.slice(0, 7)),
          dominios: dominios.map((d) => ({ domain: d.domain, rank: d.rank, backlinks: d.backlinks, spamScore: d.spamScore, firstSeen: d.firstSeen ? d.firstSeen.toISOString() : null })),
        };
      });
    }),
  );
