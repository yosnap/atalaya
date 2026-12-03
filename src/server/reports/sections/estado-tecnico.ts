import type { ReportSectionView } from "../../../shared/report-view-schema";
import { cwvFreshness, latestCwv } from "../../seo/read-model";
import { actualizadoEl, textoExterno, vistaFrescura, type SectionContext } from "./shared";

type Vista = Extract<ReportSectionView, { seccion: "estado_tecnico" }>;

/** Estado técnico: comprobación de etiquetas, auditoría de GTM y Core Web Vitals. Solo con el módulo de analíticas activo. */
export async function composeEstadoTecnico(c: SectionContext): Promise<Vista | undefined> {
  if (!(await c.data.modules.isActive("analiticas", c.siteId))) return undefined;
  const [paginas, hallazgos, cwv] = await Promise.all([c.data.tagChecks.latest(c.siteId), c.data.gtmFindings.list(c.siteId), latestCwv(c.data, c.siteId, c.ahora)]);
  const frescura = await cwvFreshness(c.data, c.siteId, cwv, c.ahora);
  const cuenta = { alto: 0, aviso: 0, info: 0 };
  for (const h of hallazgos) cuenta[h.severity] += 1;
  const ultimaComprobacion = paginas.map((p) => p.checkedAt).sort((a, b) => b.getTime() - a.getTime())[0];
  return {
    seccion: "estado_tecnico",
    actualizadoEl: ultimaComprobacion?.toISOString() ?? actualizadoEl(frescura),
    frescura: vistaFrescura(frescura),
    paginasComprobadas: paginas.length,
    paginasConAvisos: paginas.filter((p) => p.findings.some((f) => f.gravedad !== "info")).length,
    hallazgosGtm: cuenta,
    hallazgosDestacados: hallazgos.filter((h) => h.severity !== "info").slice(0, 10).map((h) => ({ gravedad: h.severity, elemento: textoExterno(h.datosExternos.nombre ?? h.element) })),
    coreWebVitals: cwv.map((p) => ({ dispositivo: textoExterno(p.device, 20), lcp: p.lcp, inp: p.inp, cls: p.cls })),
  };
}
