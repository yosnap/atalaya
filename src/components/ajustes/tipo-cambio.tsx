import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorPanel } from "@/components/error-panel";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { useEscrituraSeo } from "@/components/seo/use-escritura-seo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { tipoCambioQuery } from "@/lib/queries";
import { formatearCoste } from "@/shared/coste";
import { guardarTipoCambio } from "@/server/ui/costes-functions";

const formatoTasa = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

function Formulario({ tasa, puedeGestionar }: { tasa: number; puedeGestionar: boolean }) {
  const [texto, setTexto] = useState(formatoTasa.format(tasa));
  const cliente = useQueryClient();
  const { mutacion, error } = useEscrituraSeo<string, unknown>(null, (v) => guardarTipoCambio({ data: { tasa: v } }), "Tipo de cambio guardado.", "No hemos podido guardar el tipo de cambio. Inténtalo de nuevo.", () => {
    void cliente.invalidateQueries({ queryKey: ["tipo-cambio"] });
  });
  return (
    <form noValidate aria-label="Tipo de cambio" className="flex max-w-xl flex-col gap-5" onSubmit={(e) => { e.preventDefault(); mutacion.mutate(texto); }}>
      {puedeGestionar ? null : <InlineNotice nivel="info">Tu rol permite ver este ajuste, pero solo el propietario y los administradores pueden cambiarlo.</InlineNotice>}
      {error.general ? <InlineNotice nivel="error" title="No se ha guardado el tipo de cambio">{error.general}</InlineNotice> : null}
      <FormField id="tipo-cambio" label="Euros por dólar" hint={`Ejemplo: con ${formatoTasa.format(tasa)}, 10 USD se muestran como ${formatearCoste(10, tasa).eur}.`} errors={error.campos.tasa}>
        {(a) => <Input {...a} name="tasa" type="text" inputMode="decimal" autoComplete="off" autoCapitalize="off" autoCorrect="off" disabled={!puedeGestionar} value={texto} onChange={(e) => setTexto(e.target.value)} />}
      </FormField>
      <InlineNotice nivel="info">El euro es aproximado: se calcula con este tipo fijo, no con el cambio del día. El proveedor cobra en dólares.</InlineNotice>
      {puedeGestionar ? (
        <div>
          <Button type="submit" disabled={mutacion.isPending}>{mutacion.isPending ? "Guardando…" : "Guardar tipo de cambio"}</Button>
        </div>
      ) : null}
    </form>
  );
}

/** Tipo de cambio USD a EUR del espacio. Solo los gestores pueden cambiarlo. */
export function TipoCambio() {
  const consulta = useQuery(tipoCambioQuery());
  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando el tipo de cambio</span>
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar el tipo de cambio" />;
  return <Formulario key={consulta.data.tasa} tasa={consulta.data.tasa} puedeGestionar={consulta.data.puedeGestionar} />;
}
