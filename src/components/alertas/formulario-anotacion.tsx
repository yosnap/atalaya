import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { useBorrador } from "@/lib/drafts";
import { camposDeZod } from "@/lib/zod-fields";
import { MAX_ANNOTATION_LENGTH, annotationInputSchema } from "@/shared/alert-schema";
import { crearAnotacion } from "@/server/ui/alertas-functions";
import { useEscritura } from "./use-escritura";

const INICIAL = { fecha: "", texto: "" };
const DESDE = new Date(2020, 0, 1);

/** Nueva anotación sobre un día: aparece como marca en las gráficas de la web. */
export function FormularioAnotacion({ siteId }: { siteId: string }) {
  const borrador = useBorrador(`anotacion-${siteId}`, INICIAL);
  const v = borrador.valor;
  const { mutacion, error, setError } = useEscritura(
    siteId,
    (datos: unknown) => crearAnotacion({ data: datos }),
    "Anotación creada.",
    "No hemos podido crear la anotación. Inténtalo de nuevo.",
    borrador.descartar,
  );
  const enviar = () => {
    const analisis = annotationInputSchema.safeParse({ siteId, date: v.fecha, text: v.texto });
    if (!analisis.success) {
      setError({ campos: camposDeZod(analisis.error), general: undefined });
      return;
    }
    mutacion.mutate(analisis.data);
  };
  const e = error.campos;
  return (
    <form noValidate className="flex max-w-xl flex-col gap-4" aria-label="Nueva anotación" onSubmit={(ev) => { ev.preventDefault(); enviar(); }}>
      {error.general ? <InlineNotice nivel="error" title="No se ha creado la anotación">{error.general}</InlineNotice> : null}
      <FormField id="anotacion-fecha" label="Día" errors={e.date}>
        {(a) => <DatePicker {...a} value={v.fecha} onChange={(fecha) => borrador.cambiar({ fecha })} desde={DESDE} hasta={new Date()} etiquetaCalendario="Elegir el día de la anotación" textoLimpiar={null} />}
      </FormField>
      <FormField id="anotacion-texto" label="Qué ocurrió" hint={`Hasta ${MAX_ANNOTATION_LENGTH} caracteres, en una sola línea.`} errors={e.text}>
        {(a) => <Input {...a} name="texto" autoComplete="off" maxLength={MAX_ANNOTATION_LENGTH + 50} value={v.texto} onChange={(ev) => borrador.cambiar({ texto: ev.target.value })} />}
      </FormField>
      <div>
        <Button type="submit" disabled={mutacion.isPending}>{mutacion.isPending ? "Guardando…" : "Crear anotación"}</Button>
      </div>
    </form>
  );
}
