import { Segmentado } from "@/components/ui/segmentado";
import { ETIQUETA_RANGO, RANGOS_CAMPANAS, type RangoCampanas } from "@/shared/campanas-ui";

/** Rango de fechas de la pantalla; el valor vive en la URL. */
export function SelectorRango({ valor, onCambio }: { valor: RangoCampanas; onCambio: (r: RangoCampanas) => void }) {
  return <Segmentado etiqueta="Periodo" value={valor} onValueChange={onCambio} opciones={RANGOS_CAMPANAS.map((r) => ({ value: r, etiqueta: ETIQUETA_RANGO[r] }))} />;
}
