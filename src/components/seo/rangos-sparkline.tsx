import { descripcionTendencia } from "@/shared/ranks-calc";

const ANCHO = 96;
const ALTO = 28;
const MARGEN = 3;

/** Trazo de las últimas posiciones: arriba es mejor posición. Los huecos (fuera del top 20) cortan la línea. */
export function RangosSparkline({ tendencia }: { tendencia: readonly (number | null)[] }) {
  const alt = descripcionTendencia(tendencia);
  const valores = tendencia.filter((p): p is number => p !== null);
  if (valores.length === 0) return <span className="text-tenue">Sin datos</span>;
  const min = Math.min(...valores);
  const max = Math.max(...valores);
  const paso = tendencia.length > 1 ? (ANCHO - 2 * MARGEN) / (tendencia.length - 1) : 0;
  const y = (p: number) => (max === min ? ALTO / 2 : MARGEN + ((p - min) / (max - min)) * (ALTO - 2 * MARGEN));
  const tramos: string[] = [];
  let actual: string[] = [];
  tendencia.forEach((p, i) => {
    if (p === null) {
      if (actual.length > 0) tramos.push(actual.join(" "));
      actual = [];
    } else actual.push(`${actual.length === 0 ? "M" : "L"}${(MARGEN + i * paso).toFixed(1)},${y(p).toFixed(1)}`);
  });
  if (actual.length > 0) tramos.push(actual.join(" "));
  const ultimo = tendencia.length - 1;
  const ultimoValor = tendencia[ultimo];
  return (
    <svg role="img" aria-label={alt} viewBox={`0 0 ${ANCHO} ${ALTO}`} width={ANCHO} height={ALTO} className="inline-block text-texto">
      <title>{alt}</title>
      {tramos.map((d) => (
        <path key={d} d={d} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {ultimoValor !== null && ultimoValor !== undefined ? <circle cx={MARGEN + ultimo * paso} cy={y(ultimoValor)} r={2.2} fill="currentColor" /> : null}
    </svg>
  );
}
