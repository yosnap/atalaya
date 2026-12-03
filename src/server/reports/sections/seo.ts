import type { ReportSectionView } from "../../../shared/report-view-schema";
import { seoSummary } from "../../seo/read-model";
import { actualizadoEl, peorFrescura, vistaFrescura, type SectionContext } from "./shared";

type Vista = Extract<ReportSectionView, { seccion: "seo" }>;

/** Sección SEO: problemas abiertos, posición media y Search Console. Módulo apagado: se omite sin calcular. */
export async function composeSeo(c: SectionContext): Promise<Vista | undefined> {
  if (!(await c.data.modules.isActive("seo", c.siteId))) return undefined;
  const r = await seoSummary(c.data, c.siteId, c.ahora);
  const frescura = peorFrescura([r.freshness.positions, r.freshness.searchConsole]);
  return {
    seccion: "seo",
    actualizadoEl: actualizadoEl(frescura),
    frescura: vistaFrescura(frescura),
    problemasAbiertos: { critica: r.issues.critica, alta: r.issues.alta, media: r.issues.media, baja: r.issues.baja },
    posicionMedia: r.averagePosition,
    palabrasConPosicion: r.rankedKeywords,
    searchConsole: { clics: r.searchConsole.clicks, impresiones: r.searchConsole.impressions },
  };
}
