import { Select } from "@/components/ui/select";
import { COMPARAR, ETIQUETA_PERIODO, FUENTES_URL, PERIODOS, type Comparar, type FuenteUrl, type Periodo } from "@/shared/analiticas";

const ETIQUETA_FUENTE_URL: Record<FuenteUrl, string> = {
  ga4: "Google Analytics 4",
  "search-console": "Search Console",
  cloudflare: "Cloudflare",
  clarity: "Microsoft Clarity",
};
const ETIQUETA_COMPARAR: Record<Comparar, string> = { no: "Sin comparar", si: "Con el periodo anterior" };

interface Propiedades {
  periodo: Periodo;
  fuente: FuenteUrl;
  comparar: Comparar;
  onCambio: (cambio: { periodo?: Periodo; fuente?: FuenteUrl; comparar?: Comparar }) => void;
}

/** Filtros de la pantalla: cada cambio va a la URL, así que atrás, adelante y los enlaces conservan la vista. */
export function FiltrosAnaliticas({ periodo, fuente, comparar, onCambio }: Propiedades) {
  return (
    <div className="flex flex-wrap gap-3">
      <div className="w-52">
        <Select aria-label="Periodo" value={periodo} onValueChange={(v) => onCambio({ periodo: v as Periodo })} options={PERIODOS.map((p) => ({ value: p, label: ETIQUETA_PERIODO[p] }))} />
      </div>
      <div className="w-56">
        <Select aria-label="Fuente" value={fuente} onValueChange={(v) => onCambio({ fuente: v as FuenteUrl })} options={FUENTES_URL.map((f) => ({ value: f, label: ETIQUETA_FUENTE_URL[f] }))} />
      </div>
      <div className="w-60">
        <Select aria-label="Comparación" value={comparar} onValueChange={(v) => onCambio({ comparar: v as Comparar })} options={COMPARAR.map((c) => ({ value: c, label: ETIQUETA_COMPARAR[c] }))} />
      </div>
    </div>
  );
}
