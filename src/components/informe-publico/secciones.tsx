import { FreshnessBadge } from "@/components/freshness-badge";
import { formatearValor } from "@/components/chart-line-data";
import { REPORT_SECTION_LABELS } from "@/shared/report-schema";
import type { ReportSectionView } from "@/shared/report-view-schema";

const euros = (v: number | null) => (v === null ? "Sin dato" : new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(v));
const entero = (v: number) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 }).format(v);
const variacion = (valor: number, anterior: number | null): string => {
  if (anterior === null || anterior === 0) return "Sin comparación";
  const p = ((valor - anterior) / Math.abs(anterior)) * 100;
  return `${p > 0 ? "+" : ""}${new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(p)} %`;
};

function Tabla({ titulo, columnas, filas }: { titulo: string; columnas: string[]; filas: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <caption className="sr-only">{titulo}</caption>
        <thead>
          <tr className="border-b border-linea">
            {columnas.map((c) => (
              <th key={c} scope="col" className="p-2 font-semibold">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((fila, i) => (
            <tr key={i} className="border-b border-linea">
              {fila.map((celda, j) => (j === 0 ? <th key={j} scope="row" className="p-2 font-medium">{celda}</th> : <td key={j} className="p-2">{celda}</td>))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Contenido({ s }: { s: ReportSectionView }) {
  if (s.seccion === "analiticas") {
    if (s.fuentes.length === 0) return <p className="text-tenue">No hay datos de analíticas en este periodo.</p>;
    return (
      <>
        {s.fuentes.map((f) => (
          <div key={f.fuente} className="flex flex-col gap-2">
            <h3 className="flex flex-wrap items-center gap-x-3 font-medium">
              {f.fuente}
              <FreshnessBadge estado={f.frescura.estado} ultimoDia={f.frescura.ultimoDia} />
            </h3>
            <Tabla titulo={`Métricas de ${f.fuente}`} columnas={["Métrica", "Periodo", "Periodo anterior", "Variación"]} filas={f.metricas.map((m) => [m.nombre, formatearValor(m.valor, m.unidad ?? undefined), m.anterior === null ? "Sin dato" : formatearValor(m.anterior, m.unidad ?? undefined), variacion(m.valor, m.anterior)])} />
          </div>
        ))}
      </>
    );
  }
  if (s.seccion === "seo") {
    const p = s.problemasAbiertos;
    return (
      <>
        <Tabla titulo="Resumen de SEO" columnas={["Dato", "Valor"]} filas={[["Clics en el buscador", entero(s.searchConsole.clics)], ["Impresiones", entero(s.searchConsole.impresiones)], ["Posición media", s.posicionMedia === null ? "Sin dato" : formatearValor(s.posicionMedia)], ["Palabras con posición", entero(s.palabrasConPosicion)]]} />
        <Tabla titulo="Problemas de SEO abiertos por gravedad" columnas={["Gravedad", "Abiertos"]} filas={[["Crítica", p.critica], ["Alta", p.alta], ["Media", p.media], ["Baja", p.baja]]} />
      </>
    );
  }
  if (s.seccion === "campanas") {
    return (
      <>
        <Tabla titulo="Resumen de campañas" columnas={["Dato", "Valor"]} filas={[["Gasto", euros(s.gasto)], ["Clics", entero(s.clics)], ["Conversiones", entero(s.conversiones)], ["Coste por conversión", euros(s.cpa)], ["Retorno de la inversión (ROAS)", s.roas === null ? "Sin dato" : formatearValor(s.roas)]]} />
        {s.sinConversionAEur ? <p className="text-tenue">Alguna campaña no tiene conversión a euros: su retorno no se calcula.</p> : null}
        {s.campanas.length > 0 ? <Tabla titulo="Campañas con más gasto" columnas={["Campaña", "Plataforma", "Gasto", "Conversiones"]} filas={s.campanas.map((c) => [c.nombre, c.plataforma, euros(c.gasto), entero(c.conversiones)])} /> : null}
      </>
    );
  }
  return (
    <>
      <Tabla titulo="Resumen del estado técnico" columnas={["Dato", "Valor"]} filas={[["Páginas comprobadas", entero(s.paginasComprobadas)], ["Páginas con avisos", entero(s.paginasConAvisos)], ["Hallazgos de etiquetas (altos)", entero(s.hallazgosGtm.alto)], ["Hallazgos de etiquetas (avisos)", entero(s.hallazgosGtm.aviso)]]} />
      {s.hallazgosDestacados.length > 0 ? <Tabla titulo="Hallazgos destacados" columnas={["Elemento", "Gravedad"]} filas={s.hallazgosDestacados.map((h) => [h.elemento, h.gravedad])} /> : null}
      {s.coreWebVitals.length > 0 ? <Tabla titulo="Velocidad percibida (Core Web Vitals)" columnas={["Dispositivo", "LCP (ms)", "INP (ms)", "CLS"]} filas={s.coreWebVitals.map((c) => [c.dispositivo, c.lcp === null ? "Sin dato" : formatearValor(c.lcp), c.inp === null ? "Sin dato" : formatearValor(c.inp), c.cls === null ? "Sin dato" : formatearValor(c.cls)])} /> : null}
    </>
  );
}

/** Una sección del informe con su frescura; ningún dato de otra fuente se presenta como actual si está desfasado. */
export function SeccionInforme({ seccion }: { seccion: ReportSectionView }) {
  const id = `seccion-${seccion.seccion}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-md border border-linea bg-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id={id} className="text-base font-semibold">{REPORT_SECTION_LABELS[seccion.seccion]}</h2>
        <FreshnessBadge estado={seccion.frescura.estado} ultimoDia={seccion.frescura.ultimoDia} ultimaLecturaOk={seccion.actualizadoEl} />
      </div>
      <Contenido s={seccion} />
    </section>
  );
}
