import { Select } from "@/components/ui/select";
import type { RastreoElegibleUi } from "@/shared/rastreador-ui";

const FECHA = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Etiqueta del rastreo: fecha y puntuación, por ejemplo «10 dic, 12:25 · 61/100». */
export function etiquetaRastreo(r: RastreoElegibleUi): string {
  const fecha = r.finishedAt ? FECHA.format(new Date(r.finishedAt)).replace(".", "") : "Sin fecha";
  return `${fecha} · ${r.healthScore === null ? "sin puntuación" : `${r.healthScore}/100`}`;
}

interface Propiedades {
  rastreos: RastreoElegibleUi[];
  activo: string | null;
  onElegir: (id: string) => void;
}

/**
 * Selector de rastreo de la cabecera: solo ofrece los rastreos terminados que conservan detalle. Con uno solo no hay nada que
 * elegir y se muestra como texto. La elección vive en la URL (`?rastreo=`), no aquí.
 */
export function SelectorRastreo({ rastreos, activo, onElegir }: Propiedades) {
  if (rastreos.length === 0) return null;
  if (rastreos.length === 1) return <p className="text-tenue">Rastreo del {etiquetaRastreo(rastreos[0]!)}</p>;
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="selector-rastreo" className="text-tenue">Rastreo</label>
      <Select id="selector-rastreo" value={activo} onValueChange={onElegir} options={rastreos.map((r) => ({ value: r.id, label: etiquetaRastreo(r) }))} className="min-h-11 min-w-56" />
    </div>
  );
}
