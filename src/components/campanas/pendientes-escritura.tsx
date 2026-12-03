import { useState } from "react";
import { Loader2 } from "lucide-react";
import { AlertDialog, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { InlineNotice } from "@/components/inline-notice";
import { ETIQUETA_ACCION, ETIQUETA_PLATAFORMA_ESCRITURA, type EscriturasUi, type PendienteUi, type ValoresCambio } from "@/shared/escrituras-ui";
import { aplicarCambioFn, getEscrituras, previsualizarCambioFn } from "@/server/ui/escrituras-functions";
import { unwrap } from "@/lib/app-error";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { formatearFechaHora } from "@/lib/format";

/** Pinta un cambio como pares `campo: valor`, sin claves técnicas. */
function Valores({ cambio }: { cambio: ValoresCambio }) {
  const claves = Object.keys(cambio);
  if (claves.length === 0) return <span className="text-tenue">Sin datos</span>;
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
      {claves.map((clave) => (
        <li key={clave}>
          <span className="text-tenue">{clave}:</span> <span className="font-medium">{String(cambio[clave])}</span>
        </li>
      ))}
    </ul>
  );
}

/** Confirmación de un cambio pendiente: el cambio exacto, la cuenta atrás y el botón de aplicar. */
function ConfirmarAplicar({ pendiente, siteId, onAplicado }: { pendiente: PendienteUi; siteId: string; onAplicado: () => void }) {
  const [abierto, setAbierto] = useState(false);
  // Los minutos que quedan se calculan al abrir, no en cada render: el render tiene que ser puro.
  const [minutos, setMinutos] = useState(0);
  const cliente = useQueryClient();
  const aplicar = useMutation({
    mutationFn: async () => unwrap(await aplicarCambioFn({ data: { siteId, pendingId: pendiente.id } })),
    onSuccess: async (r) => {
      setAbierto(false);
      if (r.estado === "aplicada") toast.success("Cambio aplicado y verificado en la plataforma.");
      else if (r.estado === "dudosa") toast.warning("No se ha podido confirmar el cambio. Compruébalo en la plataforma antes de darlo por hecho.");
      else toast.error("La plataforma ha rechazado el cambio: no se ha aplicado.");
      onAplicado();
      await cliente.invalidateQueries({ queryKey: ["escrituras", siteId] });
    },
    onError: () => toast.error("No hemos podido aplicar el cambio. Inténtalo de nuevo."),
  });
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        disabled={pendiente.caducada}
        onClick={() => {
          setMinutos(Math.max(0, Math.round((new Date(pendiente.caduca).getTime() - Date.now()) / 60_000)));
          setAbierto(true);
        }}
      >
        Revisar y aplicar
      </Button>
      <AlertDialog open={abierto} onOpenChange={setAbierto}>
        <AlertDialogContent>
          <AlertDialogTitle>
            {ETIQUETA_ACCION[pendiente.accion]} en {ETIQUETA_PLATAFORMA_ESCRITURA[pendiente.plataforma]}
          </AlertDialogTitle>
          <AlertDialogDescription>Esto es lo que cambiará en la plataforma. Nada se borra y no hay vuelta atrás automática.</AlertDialogDescription>
          <div className="flex flex-col gap-2 py-2">
            <p className="text-sm font-medium">Antes</p>
            <Valores cambio={pendiente.antes} />
            <p className="text-sm font-medium">Después</p>
            <Valores cambio={pendiente.despues} />
            <p className="text-sm text-tenue">Caduca en {minutos} minutos.</p>
          </div>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="secondary" />}>Cancelar</AlertDialogClose>
            <Button disabled={aplicar.isPending} onClick={() => aplicar.mutate()}>
              {aplicar.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Aplicar cambio
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/**
 * Bandeja de cambios pendientes y auditoría de una web. Es donde una propuesta (de la web o de una clave de API)
 * se revisa con el cambio exacto y se aplica, o se deja caducar.
 */
export function PendientesEscritura({ siteId }: { siteId: string }) {
  const cliente = useQueryClient();
  const consulta = useQuery({ queryKey: ["escrituras", siteId], queryFn: async () => unwrap(await getEscrituras({ data: { siteId } })) });
  const datos: EscriturasUi | undefined = consulta.data;
  const refrescar = () => void cliente.invalidateQueries({ queryKey: ["escrituras", siteId] });

  if (consulta.isError) {
    return (
      <InlineNotice nivel="error" title="No se han podido cargar los cambios pendientes">
        <p>Vuelve a intentarlo en unos segundos.</p>
      </InlineNotice>
    );
  }
  if (consulta.isPending || !datos) {
    return (
      <p role="status" className="text-tenue">
        Cargando cambios pendientes…
      </p>
    );
  }

  return (
    <section aria-labelledby="titulo-pendientes" className="flex flex-col gap-3">
      <h3 id="titulo-pendientes" className="text-base font-semibold">Cambios pendientes de confirmar</h3>
      {datos.pendientes.length === 0 ? (
        <p className="text-sm text-tenue">No hay ningún cambio esperando confirmación. Pausar, reactivar o cambiar un presupuesto siempre pide confirmación antes de tocar la plataforma.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {datos.pendientes.map((p) => (
            <li key={p.id} className="flex flex-col gap-2 rounded-md border border-borde p-3">
              <p className="font-medium">
                {ETIQUETA_ACCION[p.accion]} · {ETIQUETA_PLATAFORMA_ESCRITURA[p.plataforma]}
                <span className="ml-2 text-sm font-normal text-tenue">{formatearFechaHora(p.creado)}</span>
              </p>
              <Valores cambio={p.despues} />
              <div className="flex items-center gap-3">
                {p.caducada ? (
                  <span className="text-sm text-tenue">Caducado: hay que volver a previsualizarlo.</span>
                ) : datos.puedeGestionar ? (
                  <ConfirmarAplicar pendiente={p} siteId={siteId} onAplicado={refrescar} />
                ) : (
                  <span className="text-sm text-tenue">Solo el propietario o un administrador puede aplicarlo.</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {datos.auditoria.length > 0 ? (
        <details>
          <summary className="cursor-pointer text-sm text-tenue">Últimos cambios aplicados ({datos.auditoria.length})</summary>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {datos.auditoria.map((a) => (
              <li key={a.id}>
                {formatearFechaHora(a.fecha)} · {ETIQUETA_ACCION[a.accion]} en {ETIQUETA_PLATAFORMA_ESCRITURA[a.plataforma]} ·{" "}
                <span className={a.resultado === "ok" ? "text-texto" : "text-tenue"}>{a.resultado === "ok" ? "verificado" : a.resultado === "dudosa" ? "sin confirmar" : "rechazado"}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

/** Botón que previsualiza un cambio de campaña y deja el pendiente para confirmarlo. */
export function ProponerCambio({ siteId, plataforma, target, accion, cambio }: { siteId: string; plataforma: "google_ads" | "meta"; target: string; accion: "pausar" | "reactivar"; cambio?: Record<string, unknown> }) {
  const cliente = useQueryClient();
  const mutacion = useMutation({
    mutationFn: async () =>
      unwrap(await previsualizarCambioFn({ data: { siteId, plataforma, accion, target, cambio: cambio ?? {} } })),
    onSuccess: async () => {
      toast.success("Cambio previsualizado. Revísalo abajo antes de aplicarlo.");
      await cliente.invalidateQueries({ queryKey: ["escrituras", siteId] });
    },
    onError: () => toast.error("No hemos podido previsualizar el cambio. Puede que falte la conexión de la plataforma o la cuenta."),
  });
  return (
    <Button variant="secondary" size="sm" disabled={mutacion.isPending} onClick={() => mutacion.mutate()}>
      {mutacion.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {accion === "pausar" ? "Pausar campaña" : "Reactivar campaña"}
    </Button>
  );
}
