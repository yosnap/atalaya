import { Interruptor } from "@/components/ui/interruptor";
import type { FilaConsumoUi } from "@/shared/consumo-ui";
import type { CosteFormateado } from "@/shared/coste";
import { SEO_FEATURE_LABELS } from "@/shared/seo";

const DESCRIPCION: Record<FilaConsumoUi["feature"], string> = {
  posiciones: "Lee cada día la posición de tus palabras clave.",
  auditoria: "Rastrea la web y detecta problemas técnicos y de contenido.",
  competidores: "Lee cada semana en qué palabras compiten tus rivales.",
  backlinks: "Lee cada mes los dominios que enlazan a tu web.",
  investigacion: "Busca palabras nuevas a partir de una semilla, solo cuando lo pides.",
  enriquecimiento: "Añade volumen, coste y dificultad a las consultas de Search Console, solo cuando lo pides.",
};

interface Propiedades {
  fila: FilaConsumoUi;
  coste: (usd: number) => CosteFormateado;
  puedeCambiar: boolean;
  pendiente: boolean;
  onCambiar: (encender: boolean) => void;
}

/** Una función de pago: interruptor, cuánto cuesta al mes con su cuenta y cuánto se ha gastado de verdad este mes. */
export function FilaFuncion({ fila, coste, puedeCambiar, pendiente, onCambiar }: Propiedades) {
  const etiqueta = SEO_FEATURE_LABELS[fila.feature];
  const idEtiqueta = `consumo-${fila.feature}`;
  const aDemanda = fila.porOperacionUsd !== null && fila.mensualUsd === 0;
  const mensual = coste(fila.mensualUsd);
  const real = coste(fila.gastoRealUsd);
  const reservado = coste(fila.reservadoUsd);
  return (
    <li className="flex flex-wrap items-start gap-4 border-b border-linea p-4 last:border-b-0">
      <div className="min-w-0 flex-1 basis-64">
        <h3 id={idEtiqueta} className="font-semibold">
          {etiqueta}
        </h3>
        <p className="text-sm text-tenue">{DESCRIPCION[fila.feature]}</p>
        <p className="mt-1 text-sm text-tenue">{fila.formula}</p>
      </div>
      <dl className="grid min-w-44 gap-1 text-sm">
        <div>
          <dt className="text-xs font-semibold tracking-wide text-tenue uppercase">{aDemanda ? "A demanda" : "Estimado al mes"}</dt>
          <dd className="tabular-nums">
            {aDemanda ? `${coste(fila.porOperacionUsd ?? 0).usd} por operación` : `${mensual.usd} (≈ ${mensual.eur})`}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold tracking-wide text-tenue uppercase">Gastado este mes</dt>
          <dd className="tabular-nums">
            {real.usd} (≈ {real.eur})
            {fila.reservadoUsd > 0 ? <span className="text-tenue"> · {reservado.usd} reservado</span> : null}
          </dd>
        </div>
      </dl>
      <Interruptor aria-labelledby={idEtiqueta} checked={fila.encendida} disabled={!puedeCambiar || pendiente} onCheckedChange={(valor) => onCambiar(valor)} />
    </li>
  );
}

/** Función futura: se muestra para que se vea el hueco, sin interruptor que funcione. */
export function FilaProximamente({ nombre }: { nombre: string }) {
  return (
    <li className="flex flex-wrap items-center gap-4 border-b border-linea p-4 last:border-b-0">
      <div className="min-w-0 flex-1 basis-64">
        <h3 id="consumo-rastreador" className="font-semibold">
          {nombre}
        </h3>
        <p id="consumo-rastreador-nota" className="text-sm text-tenue">
          Próximamente
        </p>
      </div>
      <Interruptor aria-labelledby="consumo-rastreador" aria-describedby="consumo-rastreador-nota" checked={false} disabled />
    </li>
  );
}
