import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Select } from "@/components/ui/select";
import { unwrap } from "@/lib/app-error";
import type { CuentaGoogleUi } from "@/shared/ui-contract";
import { listarRecursosGoogle, vincularRecursoGoogle } from "@/server/ui/google-functions";
import { aErrorDeFormulario, type ErrorDeFormulario } from "./errores";

type FuenteGoogle = "ga4" | "gtm" | "search_console";

const TEXTOS: Record<FuenteGoogle, { recurso: string; vacio: string }> = {
  ga4: { recurso: "Propiedad de GA4", vacio: "La cuenta no ve ninguna propiedad de GA4." },
  gtm: { recurso: "Contenedor de GTM", vacio: "La cuenta no ve ningún contenedor de GTM." },
  search_console: { recurso: "Sitio de Search Console", vacio: "La cuenta no ve ningún sitio de Search Console." },
};

/** Elegir una cuenta de Google, cargar sus recursos y enlazar uno a la web. */
export function VinculoGoogle({ siteId, source, cuentas }: { siteId: string; source: FuenteGoogle; cuentas: CuentaGoogleUi[] }) {
  const cliente = useQueryClient();
  const activas = cuentas.filter((c) => c.status === "activa");
  const [cuenta, setCuenta] = useState<string | null>(activas.length === 1 ? (activas[0]?.id ?? null) : null);
  const [recurso, setRecurso] = useState<string | null>(null);
  const [error, setError] = useState<ErrorDeFormulario>({ campos: {}, general: undefined });
  const textos = TEXTOS[source];

  const listar = useMutation({
    mutationFn: async (accountId: string) => unwrap(await listarRecursosGoogle({ data: { siteId, accountId, source } })),
    onMutate: () => {
      setError({ campos: {}, general: undefined });
      setRecurso(null);
    },
    onError: (e) => setError(aErrorDeFormulario(e, "No hemos podido cargar la lista de Google. Inténtalo de nuevo.") ?? error),
  });
  const vincular = useMutation({
    mutationFn: async (datos: { accountId: string; resourceId: string }) => unwrap(await vincularRecursoGoogle({ data: { siteId, source, ...datos } })),
    onSuccess: async () => {
      toast.success("Fuente enlazada. La primera lectura de 30 días ya está pedida.");
      await Promise.all([cliente.invalidateQueries({ queryKey: ["conexiones", siteId] }), cliente.invalidateQueries({ queryKey: ["ficha", siteId] }), cliente.invalidateQueries({ queryKey: ["webs"] })]);
    },
    onError: (e) => setError(aErrorDeFormulario(e, "No hemos podido enlazar el recurso. Inténtalo de nuevo.") ?? error),
  });

  const items = listar.data?.items ?? [];
  const idCuenta = `${source}-cuenta`;
  const idRecurso = `${source}-recurso`;
  return (
    <div className="mt-3 flex max-w-xl flex-col gap-4">
      {error.general ? <InlineNotice nivel="error" title="No se ha completado la acción">{error.general}</InlineNotice> : null}
      {activas.length > 1 ? (
        <FormField id={idCuenta} label="Cuenta de Google" errors={error.campos.accountId}>
          {(a) => (
            <Select {...a} value={cuenta} onValueChange={(v) => { setCuenta(v); listar.reset(); setRecurso(null); }} options={activas.map((c) => ({ value: c.id, label: c.email ?? c.label }))} placeholder="Elige una cuenta" />
          )}
        </FormField>
      ) : null}
      <div>
        <Button variant="secondary" disabled={!cuenta || listar.isPending} onClick={() => cuenta && listar.mutate(cuenta)}>
          {listar.isPending ? "Cargando…" : listar.data ? "Recargar la lista" : "Cargar la lista"}
        </Button>
      </div>
      {listar.data ? (
        items.length === 0 ? (
          <InlineNotice nivel="aviso">{textos.vacio}</InlineNotice>
        ) : (
          <>
            <FormField id={idRecurso} label={textos.recurso} hint="Escribe para filtrar la lista." errors={error.campos.resourceId}>
              {(a) => (
                <Combobox {...a} value={recurso} onValueChange={setRecurso} listLabel={textos.recurso} emptyText="Ningún recurso coincide." placeholder="Buscar" options={items.map((i) => ({ value: i.id, label: i.detail ? `${i.label} (${i.detail})` : i.label }))} />
              )}
            </FormField>
            <div>
              <Button disabled={!cuenta || !recurso || vincular.isPending} onClick={() => cuenta && recurso && vincular.mutate({ accountId: cuenta, resourceId: recurso })}>
                {vincular.isPending ? "Enlazando…" : "Enlazar a esta web"}
              </Button>
            </div>
          </>
        )
      ) : null}
    </div>
  );
}
