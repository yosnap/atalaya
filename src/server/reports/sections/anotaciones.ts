import type { ReportSectionView } from "../../../shared/report-view-schema";
import type { SectionContext } from "./shared";

type Vista = Extract<ReportSectionView, { seccion: "anotaciones" }>;

const MAX_VISIBLES = 50;
/** El texto de una anotación admite hasta 500 caracteres; en el informe se acota a 300. */
const TEXTO_MAX = 300;

/** Texto de una anotación saneado: sin caracteres de control y acotado. No se escapa aquí: la vista web y
 *  el PDF escapan por su cuenta, y escapar dos veces mostraría «&amp;» al cliente. */
const sanearTexto = (valor: string): string =>
  Array.from(valor, (c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c)).join("").replace(/\s+/g, " ").trim().slice(0, TEXTO_MAX);

/** Anotaciones activas del rango del informe, ordenadas por fecha. No dependen de ningún módulo: son datos
 *  internos del espacio. Sin ids ni autor. */
export async function composeAnotaciones(c: SectionContext): Promise<Vista | undefined> {
  const anotaciones = await c.data.alerts.annotations.list(c.siteId, { from: c.rango.desde, to: c.rango.hasta });
  const ordenadas = [...anotaciones].sort((a, b) => a.date.localeCompare(b.date));
  const visibles = ordenadas.slice(-MAX_VISIBLES);
  return {
    seccion: "anotaciones",
    actualizadoEl: null,
    frescura: { estado: "al_dia", ultimoDia: null },
    anotaciones: visibles.map((a) => ({ fecha: a.date, texto: sanearTexto(a.text) })),
    mas: ordenadas.length - visibles.length,
  };
}