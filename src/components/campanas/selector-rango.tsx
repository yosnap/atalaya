import { Select } from "@/components/ui/select";
import { ETIQUETA_RANGO, RANGOS_CAMPANAS, type RangoCampanas } from "@/shared/campanas-ui";

/** Rango de fechas de la pantalla; el valor vive en la URL. */
export function SelectorRango({ valor, onCambio }: { valor: RangoCampanas; onCambio: (r: RangoCampanas) => void }) {
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="rango-campanas" className="text-tenue">Periodo</label>
      <Select
        id="rango-campanas"
        value={valor}
        onValueChange={(v) => onCambio(v as RangoCampanas)}
        options={RANGOS_CAMPANAS.map((r) => ({ value: r, label: ETIQUETA_RANGO[r] }))}
      />
    </div>
  );
}
