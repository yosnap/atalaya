import { CATALOGO, FUENTE_INTERNA, FUENTES_URL } from "../../../shared/analiticas";
import type { ReportSectionView } from "../../../shared/report-view-schema";
import { addDays } from "../schedule";
import { getSiteFreshness } from "../../sync/freshness";
import { actualizadoEl, peorFrescura, vistaFrescura, type SectionContext } from "./shared";

type Vista = Extract<ReportSectionView, { seccion: "analiticas" }>;

const suma = (xs: number[]) => xs.reduce((t, x) => t + x, 0);
const dias = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000) + 1;

/** Sección de analíticas: totales del periodo y del anterior por fuente conectada; sin módulo no se lee nada. */
export async function composeAnaliticas(c: SectionContext): Promise<Vista | undefined> {
  if (!(await c.data.modules.isActive("analiticas", c.siteId))) return undefined;
  const frescuras = await getSiteFreshness(c.data, c.siteId, c.ahora);
  const n = dias(c.rango.desde, c.rango.hasta);
  const anteriorHasta = addDays(c.rango.desde, -1);
  const anteriorDesde = addDays(c.rango.desde, -n);
  const fuentes: Vista["fuentes"] = [];
  for (const url of FUENTES_URL) {
    const interna = FUENTE_INTERNA[url];
    const catalogo = CATALOGO[url];
    const frescura = frescuras[interna];
    if (!catalogo || !frescura) continue;
    const lectura = await c.data.metrics.query({ siteId: c.siteId, module: "analiticas", source: interna, from: anteriorDesde, to: c.rango.hasta });
    const totales = catalogo.metricas.flatMap((m) => {
      const filas = lectura.rows.filter((f) => f.metric === m.metric && f.dimensionKey === "");
      const actual = filas.filter((f) => f.date >= c.rango.desde).map((f) => f.value);
      if (actual.length === 0) return [];
      const previo = filas.filter((f) => f.date <= anteriorHasta).map((f) => f.value);
      const agrega = (xs: number[]) => (m.aditiva ? suma(xs) : suma(xs) / xs.length) * (m.factor ?? 1);
      // Una métrica no aditiva se agrega como media diaria: el nombre lo dice para que no parezca un total.
      const nombre = m.aditiva ? m.nombre : `${m.nombre} (media diaria)`;
      return [{ nombre, unidad: m.unidad ?? null, valor: agrega(actual), anterior: previo.length > 0 ? agrega(previo) : null }];
    });
    fuentes.push({ fuente: url, frescura: vistaFrescura(frescura), metricas: totales });
  }
  const global = peorFrescura(fuentes.map((f) => f.frescura));
  return { seccion: "analiticas", actualizadoEl: actualizadoEl(global), frescura: vistaFrescura(global), fuentes };
}
