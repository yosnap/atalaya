import { ChartLine } from "@/components/chart-line";
import type { SerieLinea } from "@/components/chart-line-data";

interface Punto {
  date: string;
  spendEur: number | null;
  unconverted: boolean;
  conversions: number;
}

/** Gasto en euros y conversiones por día, con tabla alternativa. Un día sin tipo de cambio queda sin punto. */
export function SeriesCampanas({ series, baseDia }: { series: Punto[]; baseDia: string }) {
  const gasto: SerieLinea = { id: "gasto", nombre: "Gasto (EUR)", baseDia, puntos: series.map((p) => ({ dia: p.date, valor: p.spendEur })) };
  const conversiones: SerieLinea = { id: "conversiones", nombre: "Conversiones", baseDia, puntos: series.map((p) => ({ dia: p.date, valor: p.conversions })) };
  const huecos = series.filter((p) => p.unconverted).length;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div>
        <ChartLine titulo="Gasto diario en euros" series={[gasto]} unidad="EUR" />
        {huecos > 0 ? <p className="mt-2 text-tenue">{huecos} día/s sin tipo de cambio quedan fuera de la gráfica.</p> : null}
      </div>
      <ChartLine titulo="Conversiones diarias" series={[conversiones]} />
    </div>
  );
}
