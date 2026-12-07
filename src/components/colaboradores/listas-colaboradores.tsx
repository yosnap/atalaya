import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Confirmar } from "@/components/alertas/confirmar";
import { Button } from "@/components/ui/button";
import { esSesionCaducada, mensajeDeError } from "@/lib/app-error";
import { formatearFecha } from "@/lib/format";
import { reenviarInvitacion, revocarColaborador, revocarInvitacion } from "@/server/ui/colaboradores-functions";
import { COLLABORATOR_PERMISSION_LABELS, type CollaboratorPermission } from "@/shared/collaborators";
import type { ColaboradorUi, InvitacionPendienteUi } from "@/shared/ui-contract";

/** Etiquetas cortas de los permisos para las filas. */
function Permisos({ permisos }: { permisos: CollaboratorPermission[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {permisos.map((permiso) => (
        <span key={permiso} className="inline-flex items-center rounded-full border border-linea px-2 py-0.5 text-xs">
          {COLLABORATOR_PERMISSION_LABELS[permiso].titulo}
        </span>
      ))}
    </span>
  );
}

/** Mutación sobre los colaboradores: invalida la lista y avisa de los fallos con un mensaje concreto. */
function useAccionColaboradores(siteId: string, mutationFn: () => Promise<unknown>, alExito?: () => void) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async () => {
      alExito?.();
      await cliente.invalidateQueries({ queryKey: ["colaboradores", siteId] });
    },
    onError: (error) => {
      if (esSesionCaducada(error)) return;
      toast.error(mensajeDeError(error));
    },
  });
}

/** Fila de colaborador con su estado y el botón para revocar (con confirmación). */
function FilaColaborador({ siteId, colaborador }: { siteId: string; colaborador: ColaboradorUi }) {
  const revocar = useAccionColaboradores(siteId, async () => {
    const r = await revocarColaborador({ data: { siteId, colaboradorId: colaborador.id } });
    if (!r.ok) throw new Error(r.error.message);
    toast.success(`Acceso de ${colaborador.nombre} revocado.`);
  });
  const activo = colaborador.state === "activo";
  return (
    <tr className="border-t border-linea">
      <td className="py-2.5 pr-4 align-top">
        <span className="font-medium">{colaborador.nombre}</span>
        <span className="block font-mono text-sm text-tenue">{colaborador.email}</span>
      </td>
      <td className="py-2.5 pr-4 align-top">
        <Permisos permisos={colaborador.permisos} />
      </td>
      <td className="py-2.5 pr-4 align-top">
        {activo ? (
          <span className="inline-flex items-center rounded-full border border-positivo px-2 py-0.5 text-xs text-positivo">Activo</span>
        ) : (
          <span className="text-tenue">Revocado el {colaborador.revokedAt ? formatearFecha(colaborador.revokedAt) : "—"}</span>
        )}
      </td>
      <td className="py-2.5 text-right align-top">
        {activo ? (
          <Confirmar
            etiqueta="Revocar"
            peligro
            ariaLabel={`Revocar el acceso de ${colaborador.nombre}`}
            titulo={`¿Revocar el acceso de ${colaborador.nombre}?`}
            descripcion="Perderá el acceso a esta web en la siguiente petición. Su cuenta no se borra: si la invitas de nuevo, recuperará el acceso."
            accion="Revocar"
            pendiente={revocar.isPending}
            onConfirmar={() => revocar.mutate()}
          />
        ) : null}
      </td>
    </tr>
  );
}

/** Fila de invitación pendiente, con reenviar y anular. */
function FilaInvitacion({ siteId, invitacion }: { siteId: string; invitacion: InvitacionPendienteUi }) {
  const reenviar = useAccionColaboradores(siteId, async () => {
    const r = await reenviarInvitacion({ data: { siteId, invitacionId: invitacion.id } });
    if (!r.ok) throw new Error(r.error.message);
    toast.success(`Invitación reenviada a ${invitacion.email}. El enlace anterior deja de valer.`);
  });
  const anular = useAccionColaboradores(siteId, async () => {
    const r = await revocarInvitacion({ data: { siteId, invitacionId: invitacion.id } });
    if (!r.ok) throw new Error(r.error.message);
    toast.success("Invitación anulada. Su enlace deja de valer.");
  });
  return (
    <tr className="border-t border-linea">
      <td className="py-2.5 pr-4 align-top">
        <span className="font-mono">{invitacion.email}</span>
        <span className="block text-sm text-tenue">Enviada el {formatearFecha(invitacion.createdAt)}</span>
      </td>
      <td className="py-2.5 pr-4 align-top">
        <Permisos permisos={invitacion.permisos} />
      </td>
      <td className="py-2.5 pr-4 align-top">Caduca el {formatearFecha(invitacion.expiresAt)}</td>
      <td className="py-2.5 text-right align-top">
        <span className="inline-flex gap-2">
          <Button variant="secondary" size="sm" disabled={reenviar.isPending} onClick={() => reenviar.mutate()}>
            Reenviar
          </Button>
          <Confirmar
            etiqueta="Anular"
            peligro
            ariaLabel={`Anular la invitación enviada a ${invitacion.email}`}
            titulo="¿Anular esta invitación?"
            descripcion="El enlace que se envió deja de valer de inmediato. Podrás invitar de nuevo cuando quieras."
            accion="Anular"
            pendiente={anular.isPending}
            onConfirmar={() => anular.mutate()}
          />
        </span>
      </td>
    </tr>
  );
}

/** Tarjeta de recuento: da contexto antes de la tabla sin abrir nada (referencia: Equipo de Screpy). */
function Recuento({ etiqueta, valor }: { etiqueta: string; valor: number }) {
  return (
    <div className="rounded-md border border-linea bg-panel p-4">
      <p className="text-sm text-tenue">{etiqueta}</p>
      <p className="mt-1 text-2xl font-semibold">{valor}</p>
    </div>
  );
}

/** Listados de colaboradores e invitaciones pendientes de una web. */
export function ListasColaboradores({ siteId, colaboradores, pendientes }: { siteId: string; colaboradores: ColaboradorUi[]; pendientes: InvitacionPendienteUi[] }) {
  const activos = colaboradores.filter((c) => c.state === "activo");
  const revocados = colaboradores.filter((c) => c.state === "revocado");
  const cabecera = (
    <tr className="border-b border-linea text-left text-tenue">
      <th scope="col" className="py-2 pr-4 font-medium">Persona</th>
      <th scope="col" className="py-2 pr-4 font-medium">Permisos</th>
      <th scope="col" className="py-2 pr-4 font-medium">Estado</th>
      <th scope="col" className="py-2 text-right font-medium">
        <span className="sr-only">Acciones</span>
      </th>
    </tr>
  );
  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-3 sm:grid-cols-3" data-testid="recuento-colaboradores">
        <Recuento etiqueta="Colaboradores activos" valor={activos.length} />
        <Recuento etiqueta="Invitaciones pendientes" valor={pendientes.length} />
        <Recuento etiqueta="Accesos revocados" valor={revocados.length} />
      </div>
      <section aria-labelledby="colaboradores-activos">
        <h2 id="colaboradores-activos" className="text-lg font-semibold">
          Colaboradores
        </h2>
        {activos.length === 0 ? (
          <p className="mt-2 text-tenue">Todavía no has invitado a nadie a colaborar en esta web.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>{cabecera}</thead>
              <tbody>
                {activos.map((colaborador) => (
                  <FilaColaborador key={colaborador.id} siteId={siteId} colaborador={colaborador} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {revocados.length > 0 ? (
          <details className="mt-3">
            <summary className="cursor-pointer text-tenue">Revocados ({revocados.length})</summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>{cabecera}</thead>
                <tbody>
                  {revocados.map((colaborador) => (
                    <FilaColaborador key={colaborador.id} siteId={siteId} colaborador={colaborador} />
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ) : null}
      </section>

      <section aria-labelledby="invitaciones-pendientes">
        <h2 id="invitaciones-pendientes" className="text-lg font-semibold">
          Invitaciones pendientes
        </h2>
        {pendientes.length === 0 ? (
          <p className="mt-2 text-tenue">No hay invitaciones sin aceptar.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>{cabecera}</thead>
              <tbody>
                {pendientes.map((invitacion) => (
                  <FilaInvitacion key={invitacion.id} siteId={siteId} invitacion={invitacion} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}