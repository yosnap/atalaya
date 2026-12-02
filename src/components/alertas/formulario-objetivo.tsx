import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useBorrador } from "@/lib/drafts";
import { camposDeZod } from "@/lib/zod-fields";
import { goalInputSchema } from "@/shared/alert-schema";
import { crearObjetivo } from "@/server/ui/alertas-functions";
import { SelectorMetrica } from "./selector-metrica";
import { useEscritura } from "./use-escritura";

const INICIAL = { fuente: "", metrica: "", agregacion: "suma", periodo: "mes", direccion: "minimo", meta: "" };

const numero = (texto: string): number => (texto.trim() === "" ? Number.NaN : Number(texto.replace(",", ".")));

/** Nuevo objetivo: una meta de una métrica por día, semana o mes. Crea su regla de alerta por debajo. */
export function FormularioObjetivo({ siteId }: { siteId: string }) {
  const borrador = useBorrador(`objetivo-${siteId}`, INICIAL);
  const v = borrador.valor;
  const { mutacion, error, setError } = useEscritura(
    siteId,
    (datos: unknown) => crearObjetivo({ data: datos }),
    "Objetivo creado. Se evalúa tras la próxima lectura.",
    "No hemos podido crear el objetivo. Inténtalo de nuevo.",
    borrador.descartar,
  );
  const enviar = () => {
    const analisis = goalInputSchema.safeParse({ siteId, source: v.fuente, metric: v.metrica, aggregation: v.agregacion, period: v.periodo, direction: v.direccion, target: numero(v.meta) });
    if (!analisis.success) {
      setError({ campos: camposDeZod(analisis.error), general: undefined });
      return;
    }
    mutacion.mutate(analisis.data);
  };
  const e = error.campos;
  return (
    <form noValidate className="flex max-w-xl flex-col gap-4" aria-label="Nuevo objetivo" onSubmit={(ev) => { ev.preventDefault(); enviar(); }}>
      {error.general ? <InlineNotice nivel="error" title="No se ha creado el objetivo">{error.general}</InlineNotice> : null}
      <SelectorMetrica idBase="objetivo" fuente={v.fuente} metrica={v.metrica} onCambio={(valores) => borrador.cambiar(valores)} errores={e} />
      <FormField id="objetivo-agregacion" label="Cómo se junta la métrica" errors={e.aggregation}>
        {(a) => <Select {...a} value={v.agregacion} onValueChange={(agregacion) => borrador.cambiar({ agregacion })} options={[{ value: "suma", label: "Suma de los días" }, { value: "media", label: "Media de los días" }]} />}
      </FormField>
      <FormField id="objetivo-periodo" label="Periodo" errors={e.period}>
        {(a) => <Select {...a} value={v.periodo} onValueChange={(periodo) => borrador.cambiar({ periodo })} options={[{ value: "dia", label: "Por día" }, { value: "semana", label: "Por semana" }, { value: "mes", label: "Por mes" }]} />}
      </FormField>
      <FormField id="objetivo-direccion" label="Hay que" errors={e.direction}>
        {(a) => <Select {...a} value={v.direccion} onValueChange={(direccion) => borrador.cambiar({ direccion })} options={[{ value: "minimo", label: "Llegar como mínimo a la meta" }, { value: "maximo", label: "No pasar de la meta" }]} />}
      </FormField>
      <FormField id="objetivo-meta" label="Meta" hint="Un número mayor o igual que cero." errors={e.target}>
        {(a) => <Input {...a} name="meta" inputMode="decimal" autoComplete="off" autoCapitalize="off" autoCorrect="off" value={v.meta} onChange={(ev) => borrador.cambiar({ meta: ev.target.value })} />}
      </FormField>
      <div>
        <Button type="submit" disabled={mutacion.isPending}>{mutacion.isPending ? "Creando…" : "Crear objetivo"}</Button>
      </div>
    </form>
  );
}
