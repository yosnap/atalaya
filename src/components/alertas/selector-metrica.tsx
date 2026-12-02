import { FormField } from "@/components/form-field";
import { Select } from "@/components/ui/select";
import { CATALOGO } from "@/shared/analiticas";
import { ALERT_SOURCES } from "@/shared/alert-schema";
import { ETIQUETA_FUENTE } from "@/shared/ui-contract";

interface Propiedades {
  /** Prefijo de los identificadores de los dos controles. */
  idBase: string;
  fuente: string;
  metrica: string;
  /** Un solo cambio con los dos valores: dos cambios seguidos del borrador se pisarían. */
  onCambio: (valores: { fuente: string; metrica: string }) => void;
  errores: Record<string, string[]>;
}

const FUENTES = ALERT_SOURCES.filter((f) => f in CATALOGO).map((f) => ({ value: f, label: ETIQUETA_FUENTE[f] ?? f }));

/** Fuente y métrica de una regla u objetivo: solo métricas que Atalaya lee de verdad. */
export function SelectorMetrica({ idBase, fuente, metrica, onCambio, errores }: Propiedades) {
  const metricas = (CATALOGO[fuente]?.metricas ?? []).map((m) => ({ value: m.metric, label: m.nombre }));
  return (
    <>
      <FormField id={`${idBase}-fuente`} label="Fuente" errors={errores.source}>
        {(a) => <Select {...a} value={fuente || null} onValueChange={(v) => onCambio({ fuente: v, metrica: "" })} options={FUENTES} placeholder="Elige una fuente" />}
      </FormField>
      <FormField id={`${idBase}-metrica`} label="Métrica" errors={errores.metric}>
        {(a) => <Select {...a} value={metrica || null} onValueChange={(m) => onCambio({ fuente, metrica: m })} options={metricas} disabled={fuente === ""} placeholder={fuente === "" ? "Elige antes la fuente" : "Elige una métrica"} />}
      </FormField>
    </>
  );
}
