import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CuboUptimeUi } from "@/shared/disponibilidad";
import { formatearInstanteCorto, formatearMs } from "./formato";

/** Barras de comprobaciones fallidas y correctas por tramo y línea de respuesta media (Recharts, sin animación). */
export default function UptimeGraficaCanvas({ cubos, altura }: { cubos: CuboUptimeUi[]; altura: number }) {
  const datos = cubos.map((c) => ({ desde: c.desde, correctas: c.correctas, fallidas: c.total - c.correctas, respuesta: c.respuestaMs }));
  return (
    <ResponsiveContainer width="100%" height={altura}>
      <ComposedChart data={datos} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
        <CartesianGrid stroke="var(--linea)" vertical={false} />
        <XAxis dataKey="desde" tickFormatter={(v: string) => formatearInstanteCorto(v)} stroke="var(--linea-fuerte)" tick={{ fill: "var(--tenue)", fontSize: 12 }} minTickGap={32} />
        <YAxis yAxisId="n" width={40} allowDecimals={false} stroke="var(--linea-fuerte)" tick={{ fill: "var(--tenue)", fontSize: 12 }} />
        <YAxis yAxisId="ms" orientation="right" width={56} stroke="var(--linea-fuerte)" tick={{ fill: "var(--tenue)", fontSize: 12 }} tickFormatter={(v: number) => `${v} ms`} />
        <Tooltip
          isAnimationActive={false}
          cursor={{ fill: "var(--hover)" }}
          labelFormatter={(v) => formatearInstanteCorto(String(v))}
          formatter={(valor, nombre) => [nombre === "Respuesta media" ? formatearMs(typeof valor === "number" ? valor : null) : String(valor), String(nombre)]}
          contentStyle={{ background: "var(--panel)", border: "1px solid var(--linea-fuerte)", borderRadius: 8, boxShadow: "none", color: "var(--texto)" }}
          labelStyle={{ color: "var(--texto)", fontFamily: "var(--font-mono)" }}
          itemStyle={{ color: "var(--texto)" }}
        />
        <Bar yAxisId="n" dataKey="correctas" name="Correctas" stackId="c" fill="var(--positivo)" isAnimationActive={false} />
        <Bar yAxisId="n" dataKey="fallidas" name="Fallidas" stackId="c" fill="var(--error)" isAnimationActive={false} />
        <Line yAxisId="ms" dataKey="respuesta" name="Respuesta media" type="monotone" stroke="var(--texto)" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
