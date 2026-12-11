import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { diaCorto, diaLargo, formatearValor, SUFIJO_PARCIAL, unirSeriesConParciales, type AnotacionLinea, type SerieLinea } from "./chart-line-data";

/** La serie principal lleva el color de su fuente; las de comparación van punteadas en gris. El discontinuo largo es solo para días incompletos. */
const TRAZO_COMPARACION = "2 3";
const TRAZO_INCOMPLETO = "6 5";
const COLORES_COMPARACION = ["var(--tenue)", "var(--linea-fuerte)"] as const;

interface Propiedades {
  titulo: string;
  series: SerieLinea[];
  anotaciones: AnotacionLinea[];
  unidad?: string;
  altura: number;
  /** Color de la serie principal (el de su fuente). */
  color: string;
}

/** Gráfica de líneas con Recharts: sin animación, sin sombras ni degradados, con los tokens de color. */
export default function ChartLineCanvas({ titulo, series, anotaciones, unidad, altura, color }: Propiedades) {
  const datos = unirSeriesConParciales(series);
  const derecho = series.find((s) => s.eje === "derecho");
  const nombres = new Map(series.map((s) => [s.id, s.nombre]));
  return (
    <ResponsiveContainer width="100%" height={altura}>
      <LineChart data={datos} title={titulo} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
        <CartesianGrid stroke="var(--linea)" vertical={false} />
        <XAxis dataKey="dia" tickFormatter={diaCorto} stroke="var(--linea-fuerte)" tick={{ fill: "var(--tenue)", fontSize: 12 }} minTickGap={24} />
        <YAxis yAxisId="izq" width={56} stroke="var(--linea-fuerte)" domain={[0, "auto"]} tick={{ fill: "var(--tenue)", fontSize: 12 }} tickFormatter={(v: number) => formatearValor(v)} />
        {derecho ? (
          <YAxis yAxisId="der" orientation="right" width={56} stroke="var(--linea-fuerte)" reversed={derecho.invertir === true} domain={derecho.invertir ? [1, "auto"] : [0, "auto"]} tick={{ fill: "var(--tenue)", fontSize: 12 }} tickFormatter={(v: number) => formatearValor(v)} />
        ) : null}
        <Tooltip
          isAnimationActive={false}
          cursor={{ stroke: "var(--linea-fuerte)" }}
          labelFormatter={(dia) => diaLargo(String(dia))}
          formatter={(valor, id) => [formatearValor(typeof valor === "number" ? valor : null, unidad), nombres.get(String(id).replace(SUFIJO_PARCIAL, "")) ?? String(id)]}
          contentStyle={{ background: "var(--panel)", border: "1px solid var(--linea-fuerte)", borderRadius: 8, boxShadow: "none", color: "var(--texto)" }}
          labelStyle={{ color: "var(--texto)", fontFamily: "var(--font-mono)" }}
          itemStyle={{ color: "var(--texto)" }}
        />
        {anotaciones.map((a) => (
          <ReferenceLine key={`${a.dia}-${a.texto}`} x={a.dia} stroke="var(--texto)" strokeDasharray="2 3" ifOverflow="hidden" />
        ))}
        {series.flatMap((serie, i) => {
          const principal = i === 0;
          const stroke = serie.color ?? (principal ? color : COLORES_COMPARACION[(i - 1) % COLORES_COMPARACION.length]);
          const comun = { yAxisId: serie.eje === "derecho" ? "der" : "izq", type: "monotone" as const, name: serie.nombre, stroke, strokeWidth: 2, dot: false, connectNulls: false, isAnimationActive: false };
          const lineas = [<Line key={serie.id} dataKey={serie.id} strokeDasharray={principal || serie.color ? undefined : TRAZO_COMPARACION} {...comun} />];
          if (serie.puntos.some((p) => p.incompleto)) {
            lineas.push(<Line key={`${serie.id}${SUFIJO_PARCIAL}`} dataKey={`${serie.id}${SUFIJO_PARCIAL}`} strokeDasharray={TRAZO_INCOMPLETO} legendType="none" {...comun} />);
          }
          return lineas;
        })}
      </LineChart>
    </ResponsiveContainer>
  );
}
