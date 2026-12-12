import { ChartLine, type SerieLinea } from "@/components/chart-line";
import { TarjetaKpi } from "@/components/panel/tarjeta-kpi";
import { GSC_SERIES, seriesDeUrl, type GscSerie, type InformeSearchConsoleUi, type MetricasGsc } from "@/shared/search-console-ui";
import { formatearDecimal, formatearEntero } from "./formato";

const BASE_DIA = "America/Los_Angeles";
const ROTULO: Record<GscSerie, string> = { clics: "Clics totales", impresiones: "Impresiones totales", ctr: "CTR medio", posicion: "Posición media" };
const NOMBRE: Record<GscSerie, string> = { clics: "Clics", impresiones: "Impresiones", ctr: "CTR (%)", posicion: "Posición" };

function valorDe(m: MetricasGsc, serie: GscSerie): number {
  return serie === "clics" ? m.clics : serie === "impresiones" ? m.impresiones : serie === "ctr" ? m.ctr * 100 : m.posicion;
}

function cifra(m: MetricasGsc, serie: GscSerie): string {
  if (serie === "clics") return formatearEntero(m.clics);
  if (serie === "impresiones") return formatearEntero(m.impresiones);
  if (serie === "ctr") return `${formatearDecimal(m.ctr * 100)} %`;
  return m.posicion > 0 ? formatearDecimal(m.posicion) : "—";
}

/** Variación porcentual frente al periodo anterior; `null` sin periodo anterior o con base cero. */
function variacion(actual: MetricasGsc, anterior: MetricasGsc | null, serie: GscSerie): number | null {
  if (!anterior) return null;
  const base = valorDe(anterior, serie);
  if (!(base > 0)) return null;
  return ((valorDe(actual, serie) - base) / base) * 100;
}

/**
 * Clics e impresiones van en el eje izquierdo. La posición, si está elegida, usa el eje derecho invertido (el 1
 * arriba); si no, el CTR usa el derecho. Con las cuatro elegidas el CTR vuelve al izquierdo para no tener tres escalas.
 */
function seriesDeGrafica(datos: InformeSearchConsoleUi, elegidas: GscSerie[]): SerieLinea[] {
  const hayPosicion = elegidas.includes("posicion");
  return elegidas.map((serie) => {
    const derecho = serie === "posicion" || (serie === "ctr" && !hayPosicion);
    return {
      id: serie,
      nombre: NOMBRE[serie],
      baseDia: BASE_DIA,
      color: `var(--serie-${serie})`,
      eje: derecho ? ("derecho" as const) : undefined,
      invertir: serie === "posicion" ? true : undefined,
      puntos: datos.serie.map((p) => ({ dia: p.fecha, valor: serie === "posicion" && p.posicion <= 0 ? null : valorDe(p, serie) })),
    };
  });
}

interface Propiedades {
  datos: InformeSearchConsoleUi;
  series: string | undefined;
  onSeries: (series: string) => void;
}

/** Cuatro tarjetas seleccionables (`?series=`) y la gráfica de doble eje con tabla alternativa. */
export function GraficaSearchConsole({ datos, series, onSeries }: Propiedades) {
  const elegidas = seriesDeUrl(series);
  const alternar = (serie: GscSerie) => {
    const nuevas = elegidas.includes(serie) ? elegidas.filter((s) => s !== serie) : GSC_SERIES.filter((s) => s === serie || elegidas.includes(s));
    // Siempre queda una serie visible: la última no se puede apagar.
    if (nuevas.length > 0) onSeries(nuevas.join(","));
  };
  const totales = datos.totales;
  return (
    <div className="flex flex-col gap-4">
      {totales ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {GSC_SERIES.map((serie) => (
            <TarjetaKpi key={serie} rotulo={ROTULO[serie]} cifra={cifra(totales.actual, serie)} serie={serie} variacion={variacion(totales.actual, totales.anterior, serie)} menorEsMejor={serie === "posicion"} seleccionada={elegidas.includes(serie)} alAlternar={() => alternar(serie)} />
          ))}
        </div>
      ) : null}
      <ChartLine titulo={datos.granularidad === "semanal" ? "Rendimiento por semana" : "Rendimiento por día"} series={seriesDeGrafica(datos, elegidas)} altura={280} />
    </div>
  );
}
