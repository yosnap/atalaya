import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { unwrap } from "@/lib/app-error";
import { formatearFechaHora } from "@/lib/format";
import { crmdevVinculoQuery } from "@/lib/queries";
import { desvincularCrmdev, refrescarVinculoCrmdev, vincularCrmdev } from "@/server/ui/crmdev-functions";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { SelectorCrmdev } from "./selector-crmdev";

/** Vínculo de una web con CRMDev: el guardado se ve siempre, con la fecha de su último nombre; el selector solo con CRMDev disponible. */
export function VinculoCrmdev({ siteId, puedeGestionar }: { siteId: string; puedeGestionar: boolean }) {
  const cliente = useQueryClient();
  const vinculo = useQuery(crmdevVinculoQuery(siteId));
  const [clienteId, setClienteId] = useState<string | null>(null);
  const [proyectoId, setProyectoId] = useState<string | null>(null);
  const [errores, setErrores] = useState<string[] | undefined>();
  // Con vínculo ya guardado se muestran la información y los botones; el selector solo al vincular o al pedir cambiar.
  const [cambiando, setCambiando] = useState(false);
  const refrescar = () => cliente.invalidateQueries({ queryKey: ["crmdev", "vinculo", siteId] });

  const vincular = useMutation({
    mutationFn: async (id: string) => unwrap(await vincularCrmdev({ data: { siteId, projectId: id } })),
    onMutate: () => setErrores(undefined),
    onSuccess: async () => {
      setProyectoId(null);
      setClienteId(null);
      setCambiando(false);
      toast.success("Web vinculada con CRMDev.");
      await refrescar();
    },
    onError: (e) => setErrores(aErrorDeFormulario(e, "No hemos podido vincular con CRMDev. Inténtalo de nuevo.")?.campos.projectId),
  });
  const desvincular = useMutation({
    mutationFn: async () => unwrap(await desvincularCrmdev({ data: { siteId } })),
    onSuccess: async () => {
      toast.success("Vínculo con CRMDev quitado.");
      await refrescar();
    },
    onError: (e) => void aErrorDeFormulario(e, "No hemos podido quitar el vínculo."),
  });
  const sincronizar = useMutation({
    mutationFn: async () => unwrap(await refrescarVinculoCrmdev({ data: { siteId } })),
    onSuccess: async () => {
      toast.success("Datos actualizados desde CRMDev.");
      await refrescar();
    },
    onError: (e) => void aErrorDeFormulario(e, "No hemos podido actualizar la sincronización con CRMDev."),
  });

  const guardado = vinculo.data;
  // Sin vínculo el selector sale siempre; con vínculo, solo cuando se ha pedido cambiarlo.
  const muestraSelector = !guardado || (cambiando && puedeGestionar);
  const cerrarCambio = () => {
    setCambiando(false);
    setClienteId(null);
    setProyectoId(null);
    setErrores(undefined);
  };

  return (
    <div className="mt-3 flex flex-col gap-4">
      {guardado ? (
        <div className="flex flex-wrap items-start justify-between gap-3" data-testid="vinculo-crmdev">
          <p>
            <span className="font-medium">{guardado.projectName ?? guardado.projectId}</span>
            {guardado.clientName ? <> · {guardado.clientName}</> : null}
            <span className="block text-sm text-tenue">
              {guardado.nameAt ? `Nombre leído de CRMDev el ${formatearFechaHora(guardado.nameAt, "Europe/Madrid")}.` : "Sin fecha de lectura del nombre."}
            </span>
          </p>
          {puedeGestionar ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={sincronizar.isPending} onClick={() => sincronizar.mutate()}>
                {sincronizar.isPending ? "Sincronizando…" : "Sincronizar con CRMDev"}
              </Button>
              <Button variant="secondary" onClick={() => { setErrores(undefined); setCambiando(true); }}>
                Cambiar vínculo
              </Button>
              <Button variant="secondary" disabled={desvincular.isPending} onClick={() => desvincular.mutate()}>
                Quitar vínculo
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-tenue">Esta web no está vinculada con CRMDev.</p>
      )}
      {puedeGestionar && muestraSelector ? (
        <div className="flex flex-col gap-4" data-testid="vinculo-crmdev-cambiar">
          <SelectorCrmdev idBase="vinculo" horizontal clienteId={clienteId} proyectoId={proyectoId} onClienteChange={setClienteId} onProyectoChange={setProyectoId} errores={errores} />
          <div className="flex flex-wrap gap-3">
            <Button disabled={!proyectoId || vincular.isPending} onClick={() => proyectoId && vincular.mutate(proyectoId)}>
              {vincular.isPending ? "Guardando…" : guardado ? "Guardar cambios" : "Vincular con CRMDev"}
            </Button>
            {guardado ? (
              <Button variant="secondary" onClick={cerrarCambio}>Cancelar</Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {vinculo.isError ? <InlineNotice nivel="aviso">No se ha podido leer el vínculo guardado.</InlineNotice> : null}
    </div>
  );
}
