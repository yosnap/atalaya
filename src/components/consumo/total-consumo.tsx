import { Link } from "@tanstack/react-router";
import { Tarjeta } from "@/components/panel/tarjeta";
import type { ConsumoUi } from "@/shared/consumo-ui";
import type { CosteFormateado } from "@/shared/coste";

function Dato({ rotulo, valor, apoyo }: { rotulo: string; valor: CosteFormateado; apoyo?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold tracking-wide text-tenue uppercase">{rotulo}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{valor.usd}</dd>
      <dd className="text-sm text-tenue tabular-nums">≈ {valor.eur}</dd>
      {apoyo ? <dd className="mt-1 text-xs text-tenue">{apoyo}</dd> : null}
    </div>
  );
}

/** Tres cifras: lo que estima esta web, lo comprometido en el espacio y el tope. Sin datos la barra queda vacía, no al 100 %. */
export function TotalConsumo({ consumo, coste }: { consumo: ConsumoUi; coste: (usd: number) => CosteFormateado }) {
  const proporcion = consumo.topeUsd > 0 ? Math.min(100, (consumo.comprometidoEspacioUsd / consumo.topeUsd) * 100) : 0;
  return (
    <Tarjeta titulo="Resumen del mes" detalle={`Mes ${consumo.mes}. El tope y lo comprometido son de todo el espacio, no solo de esta web.`}>
      <div className="p-4">
        <dl className="grid gap-4 sm:grid-cols-3">
          <Dato rotulo="Estimado de esta web al mes" valor={coste(consumo.totalEstimadoMensualUsd)} apoyo="Solo lo que está encendido." />
          <Dato rotulo="Comprometido este mes en el espacio" valor={coste(consumo.comprometidoEspacioUsd)} apoyo="Gastado más reservado, todas las webs." />
          <Dato rotulo="Tope mensual del espacio" valor={coste(consumo.topeUsd)} />
        </dl>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-hover" role="img" aria-label={`Comprometido ${Math.round(proporcion)} % del tope del espacio`}>
          <div className="h-full bg-texto" style={{ width: `${proporcion}%` }} />
        </div>
        <p className="mt-3 text-sm text-tenue">
          El tope se edita en{" "}
          <Link to="/integraciones/dataforseo" className="underline">
            Integraciones, Datos SEO avanzados
          </Link>
          . El euro es aproximado: usa el tipo de cambio de los{" "}
          <Link to="/ajustes/costes" className="underline">
            Ajustes del espacio
          </Link>
          .
        </p>
      </div>
    </Tarjeta>
  );
}
