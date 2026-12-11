import { Segmentado } from "@/components/ui/segmentado";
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
    <div className="flex flex-wrap items-center gap-3">
      <Segmentado etiqueta="Periodo" value={periodo} onValueChange={(v) => onCambio({ periodo: v })} opciones={PERIODOS.map((p) => ({ value: p, etiqueta: ETIQUETA_PERIODO[p] }))} />
      <Segmentado etiqueta="Fuente" value={fuente} onValueChange={(v) => onCambio({ fuente: v })} opciones={FUENTES_URL.map((f) => ({ value: f, etiqueta: ETIQUETA_FUENTE_URL[f] }))} />
      <Segmentado etiqueta="Comparación" value={comparar} onValueChange={(v) => onCambio({ comparar: v })} opciones={COMPARAR.map((c) => ({ value: c, etiqueta: ETIQUETA_COMPARAR[c] }))} />
    </div>
  );
}
