import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { unwrap } from "@/lib/app-error";
import type { CuentaAnunciosUi, ProveedorAnunciosUi } from "@/shared/anuncios-ui";
import { ETIQUETA_PLATAFORMA } from "@/shared/campanas-ui";
import { descubrirCuentasAds, vincularCuentaAds } from "@/server/ui/anuncios-functions";
import { useEscrituraCampanas } from "./use-escritura-campanas";

/** Buscar las cuentas de anuncios de una conexión y ligar una a la web: una cuenta por plataforma y web. */
export function VincularCuenta({ siteId, proveedor, cuentas, alCambiar }: { siteId: string; proveedor: ProveedorAnunciosUi; cuentas: CuentaAnunciosUi[]; alCambiar: () => Promise<unknown> }) {
  const [cuenta, setCuenta] = useState<string | null>(null);
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null);
  const libres = cuentas.filter((c) => c.providerAccountId === proveedor.id && !c.ligadaAEstaWeb);
  const ligada = cuentas.find((c) => c.platform === proveedor.platform && c.ligadaAEstaWeb);
  const buscar = useMutation({
    mutationFn: async () => unwrap(await descubrirCuentasAds({ data: { platform: proveedor.platform, accountId: proveedor.id } })),
    onMutate: () => setErrorBusqueda(null),
    onSuccess: async (r) => {
      if (r.error) {
        setErrorBusqueda(r.error.message);
        return;
      }
      toast.success(r.cuentas.length === 0 ? "La conexión no ve ninguna cuenta de anuncios." : `Encontradas ${r.cuentas.length} cuentas de anuncios.`);
      await alCambiar();
    },
    onError: (e) => void setErrorBusqueda(aErrorDeFormulario(e, "No hemos podido buscar las cuentas. Inténtalo de nuevo.")?.general ?? null),
  });
  const vincular = useEscrituraCampanas(siteId, (v: { adAccountId: string }) => vincularCuentaAds({ data: { siteId, ...v } }), "Cuenta ligada. La lectura de 30 días ya está pedida.", "No hemos podido ligar la cuenta. Inténtalo de nuevo.", () => setCuenta(null));
  const nombre = ETIQUETA_PLATAFORMA[proveedor.platform];
  return (
    <div className="mt-3 flex max-w-xl flex-col gap-3">
      {errorBusqueda ? <InlineNotice nivel="error" title="No se han podido buscar las cuentas">{errorBusqueda}</InlineNotice> : null}
      {ligada ? (
        <p>Cuenta ligada a esta web: <span className="font-mono">{ligada.externalId}</span> ({ligada.currency}). Cada web usa una sola cuenta de {nombre}.</p>
      ) : (
        <>
          <div><Button variant="secondary" disabled={buscar.isPending || proveedor.status !== "activa"} onClick={() => buscar.mutate()}>{buscar.isPending ? "Buscando…" : "Buscar cuentas de anuncios"}</Button></div>
          {libres.length > 0 ? (
            <form noValidate className="flex flex-col gap-3" aria-label={`Ligar una cuenta de ${nombre}`} onSubmit={(ev) => { ev.preventDefault(); if (cuenta) vincular.mutacion.mutate({ adAccountId: cuenta }); }}>
              {vincular.error.general ? <InlineNotice nivel="error" title="No se ha ligado la cuenta">{vincular.error.general}</InlineNotice> : null}
              <FormField id={`cuenta-${proveedor.id}`} label={`Cuenta de ${nombre}`} hint="Escribe para filtrar la lista." errors={vincular.error.campos.adAccountId}>
                {(a) => <Combobox {...a} value={cuenta} onValueChange={setCuenta} listLabel={`Cuentas de ${nombre}`} emptyText="Ninguna cuenta coincide." placeholder="Buscar" options={libres.map((c) => ({ value: c.id, label: `${c.datosExternos.displayName ?? c.externalId} (${c.currency})` }))} />}
              </FormField>
              <div><Button type="submit" disabled={!cuenta || vincular.mutacion.isPending}>{vincular.mutacion.isPending ? "Ligando…" : "Ligar a esta web"}</Button></div>
            </form>
          ) : null}
        </>
      )}
    </div>
  );
}
