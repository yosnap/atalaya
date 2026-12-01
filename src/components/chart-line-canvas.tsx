import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { diaCorto, diaLargo, formatearValor, unirSeries, type AnotacionLinea, type SerieLinea } from "./chart-line-data";

/** Trazos distintos además del color: la serie 2 en discontinuo, la 3 en punteado. */
const TRAZOS = [undefined, "6 4", "2 3"] as const;
const COLORES = ["var(--texto)", "var(--tenue)", "var(--linea-fuerte)"] as const;

interface Propiedades {
  titulo: string;
  series: SerieLinea[];
  anotaciones: AnotacionLinea[];
  unidad?: string;
  altura: number;
}

/** Gráfica de líneas con Recharts: sin animación, sin sombras ni degradados, con los tokens de color. */
export default function ChartLineCanvas({ titulo, series, anotaciones, unidad, altura }: Propiedades) {
  const datos = unirSeries(series);
  const nombres = new Map(series.map((s) => [s.id, s.nombre]));
  return (
    <ResponsiveContainer width="100%" height={altura}>
      <LineChart data={datos} title={titulo} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
        <CartesianGrid stroke="var(--linea)" vertical={false} />
        <XAxis dataKey="dia" tickFormatter={diaCorto} stroke="var(--linea-fuerte)" tick={{ fill: "var(--tenue)", fontSize: 12 }} minTickGap={24} />
        <YAxis width={56} stroke="var(--linea-fuerte)" tick={{ fill: "var(--tenue)", fontSize: 12 }} tickFormatter={(v: number) => formatearValor(v)} />
        <Tooltip
          isAnimationActive={false}
          cursor={{ stroke: "var(--linea-fuerte)" }}
          labelFormatter={(dia) => diaLargo(String(dia))}
          formatter={(valor, id) => [formatearValor(typeof valor === "number" ? valor : null, unidad), nombres.get(String(id)) ?? String(id)]}
          contentStyle={{ background: "var(--panel)", border: "1px solid var(--linea-fuerte)", borderRadius: 4, boxShadow: "none", color: "var(--texto)" }}
          labelStyle={{ color: "var(--texto)", fontFamily: "var(--font-mono)" }}
          itemStyle={{ color: "var(--texto)" }}
        />
        {anotaciones.map((a) => (
          <ReferenceLine key={`${a.dia}-${a.texto}`} x={a.dia} stroke="var(--texto)" strokeDasharray="2 3" ifOverflow="hidden" />
        ))}
        {series.map((serie, i) => (
          <Line
            key={serie.id}
            type="monotone"
            dataKey={serie.id}
            name={serie.nombre}
            stroke={COLORES[i % COLORES.length]}
            strokeDasharray={TRAZOS[i % TRAZOS.length]}
            strokeWidth={2}
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
