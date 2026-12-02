import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useBorrador } from "@/lib/drafts";
import { camposDeZod } from "@/lib/zod-fields";
import { alertRuleInputSchema } from "@/shared/alert-schema";
import { crearRegla } from "@/server/ui/alertas-functions";
import { SelectorMetrica } from "./selector-metrica";
import { SIN_ERROR, useEscritura } from "./use-escritura";

const INICIAL = { kind: "umbral", fuente: "", metrica: "", operador: "mayor", umbral: "", direccion: "sube", porcentaje: "", ventana: "7" };

const numero = (texto: string): number => (texto.trim() === "" ? Number.NaN : Number(texto.replace(",", ".")));

/** Nueva regla de alerta de umbral o de variación; valida con el mismo esquema que la API. */
export function FormularioRegla({ siteId }: { siteId: string }) {
  const borrador = useBorrador(`regla-${siteId}`, INICIAL);
  const v = borrador.valor;
  const { mutacion, error, setError } = useEscritura(
    siteId,
    (datos: unknown) => crearRegla({ data: datos }),
    "Regla creada. Se evalúa tras la próxima lectura.",
    "No hemos podido crear la regla. Inténtalo de nuevo.",
    borrador.descartar,
  );

  const enviar = () => {
    const datos =
      v.kind === "umbral"
        ? { siteId, kind: "umbral", source: v.fuente, metric: v.metrica, operator: v.operador, threshold: numero(v.umbral) }
        : { siteId, kind: "variacion", source: v.fuente, metric: v.metrica, direction: v.direccion, percent: numero(v.porcentaje), windowDays: Number(v.ventana) };
    const analisis = alertRuleInputSchema.safeParse(datos);
    if (!analisis.success) {
      setError({ campos: camposDeZod(analisis.error), general: undefined });
      return;
    }
    mutacion.mutate(analisis.data);
  };
  const e = error.campos;
  return (
    <form noValidate className="flex max-w-xl flex-col gap-4" aria-label="Nueva regla" onSubmit={(ev) => { ev.preventDefault(); enviar(); }}>
      {error.general ? <InlineNotice nivel="error" title="No se ha creado la regla">{error.general}</InlineNotice> : null}
      <FormField id="regla-tipo" label="Tipo de regla" errors={e.kind}>
        {(a) => (
          <Select {...a} value={v.kind} onValueChange={(kind) => { borrador.cambiar({ kind }); setError(SIN_ERROR); }} options={[{ value: "umbral", label: "Umbral: un valor pasa un límite" }, { value: "variacion", label: "Variación: cambia un porcentaje" }]} />
        )}
      </FormField>
      <SelectorMetrica idBase="regla" fuente={v.fuente} metrica={v.metrica} onCambio={(valores) => borrador.cambiar(valores)} errores={e} />
      {v.kind === "umbral" ? (
        <>
          <FormField id="regla-operador" label="Avisar cuando el valor diario sea" errors={e.operator}>
            {(a) => <Select {...a} value={v.operador} onValueChange={(operador) => borrador.cambiar({ operador })} options={[{ value: "mayor", label: "Mayor que el umbral" }, { value: "menor", label: "Menor que el umbral" }]} />}
          </FormField>
          <FormField id="regla-umbral" label="Umbral" errors={e.threshold}>
            {(a) => <Input {...a} name="umbral" inputMode="decimal" autoComplete="off" autoCapitalize="off" autoCorrect="off" value={v.umbral} onChange={(ev) => borrador.cambiar({ umbral: ev.target.value })} />}
          </FormField>
        </>
      ) : (
        <>
          <FormField id="regla-direccion" label="Avisar cuando la métrica" errors={e.direction}>
            {(a) => <Select {...a} value={v.direccion} onValueChange={(direccion) => borrador.cambiar({ direccion })} options={[{ value: "sube", label: "Suba" }, { value: "baja", label: "Baje" }]} />}
          </FormField>
          <FormField id="regla-porcentaje" label="Porcentaje de cambio" hint="Entre 1 y 1000." errors={e.percent}>
            {(a) => <Input {...a} name="porcentaje" inputMode="decimal" autoComplete="off" autoCapitalize="off" autoCorrect="off" value={v.porcentaje} onChange={(ev) => borrador.cambiar({ porcentaje: ev.target.value })} />}
          </FormField>
          <FormField id="regla-ventana" label="Comparado con" errors={e.windowDays}>
            {(a) => <Select {...a} value={v.ventana} onValueChange={(ventana) => borrador.cambiar({ ventana })} options={[{ value: "7", label: "Los 7 días anteriores" }, { value: "28", label: "Los 28 días anteriores" }]} />}
          </FormField>
        </>
      )}
      <div>
        <Button type="submit" disabled={mutacion.isPending}>{mutacion.isPending ? "Creando…" : "Crear regla"}</Button>
      </div>
    </form>
  );
}
