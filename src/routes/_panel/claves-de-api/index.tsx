import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { KeyRound, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorPanel } from "@/components/error-panel";
import { AlertDialog, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { esSesionCaducada, mensajeDeError, unwrap } from "@/lib/app-error";
import { formatearFecha } from "@/lib/format";
import { clavesQuery } from "@/lib/queries";
import { revokeClave } from "@/server/ui/ui-functions";
import { ETIQUETA_ALCANCE, type ClaveUi } from "@/shared/ui-contract";

export const Route = createFileRoute("/_panel/claves-de-api/")({
  head: () => ({ meta: [{ title: "Claves de API · Atalaya" }] }),
  component: Claves,
});

function estadoDe(clave: ClaveUi): "Revocada" | "Caducada" | "Activa" {
  if (clave.revokedAt) return "Revocada";
  if (clave.expiresAt && new Date(clave.expiresAt).getTime() <= Date.now()) return "Caducada";
  return "Activa";
}

function Claves() {
  const consulta = useQuery(clavesQuery());
  const cliente = useQueryClient();
  const [aRevocar, setARevocar] = useState<ClaveUi | null>(null);

  const revocar = useMutation({
    mutationFn: async (id: string) => unwrap(await revokeClave({ data: { id } })),
    onSuccess: async () => {
      setARevocar(null);
      await cliente.invalidateQueries({ queryKey: ["claves"] });
      toast.success("Clave revocada. Deja de funcionar de inmediato.");
    },
    onError: (error) => {
      setARevocar(null);
      if (!esSesionCaducada(error)) toast.error(mensajeDeError(error));
    },
  });

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl leading-tight font-semibold">Claves de API</h1>
          <p className="mt-1 text-tenue">Claves del espacio para la API REST y el servidor MCP.</p>
        </div>
        <Link to="/claves-de-api/nueva" className={buttonVariants({ variant: "primary" })}>
          <Plus aria-hidden="true" />
          Nueva clave
        </Link>
      </div>

      <div className="mt-6" aria-live="polite">
        {consulta.isPending ? (
          <div className="flex flex-col gap-2" role="status" aria-label="Cargando claves">
            {[0, 1].map((i) => <Skeleton key={i} className="h-16 w-full" />)}
          </div>
        ) : consulta.isError ? (
          <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se han podido cargar las claves" />
        ) : consulta.data.length === 0 ? (
          <div className="rounded-md border border-linea bg-panel p-8 text-center">
            <p className="text-lg font-semibold">Todavía no hay claves</p>
            <p className="mt-1 text-tenue">Crea una para conectar un cliente a la API o al servidor MCP.</p>
            <Link to="/claves-de-api/nueva" className={buttonVariants({ variant: "primary", className: "mt-4" })}>
              <KeyRound aria-hidden="true" />
              Nueva clave
            </Link>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {consulta.data.map((clave) => {
              const estado = estadoDe(clave);
              return (
                <li key={clave.id} className="rounded-md border border-linea bg-panel p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{clave.name}</p>
                      <p className="font-mono text-sm text-tenue">{clave.prefix}…</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="rounded-sm border border-linea-fuerte px-2 py-0.5 text-sm font-medium">{estado}</span>
                      {estado === "Activa" ? (
                        <Button variant="secondary" size="sm" onClick={() => setARevocar(clave)} aria-label={`Revocar la clave ${clave.name}`}>
                          Revocar
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Alcances">
                    {clave.scopes.map((s) => (
                      <li key={s} className="rounded-sm border border-linea-fuerte px-1.5 py-0.5 text-xs font-medium">{ETIQUETA_ALCANCE[s]}</li>
                    ))}
                  </ul>
                  <p className="mt-3 text-sm text-tenue">
                    Creada el <span className="font-mono">{formatearFecha(clave.createdAt)}</span> · Caduca{" "}
                    {clave.expiresAt ? <span className="font-mono">{formatearFecha(clave.expiresAt)}</span> : "nunca"}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <AlertDialog open={aRevocar !== null} onOpenChange={(abierto) => { if (!abierto) setARevocar(null); }}>
        <AlertDialogContent>
          <AlertDialogTitle>¿Revocar la clave «{aRevocar?.name}»?</AlertDialogTitle>
          <AlertDialogDescription>
            Los clientes que la usen dejarán de poder acceder en el momento. Esta acción no se puede deshacer.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogClose className={buttonVariants({ variant: "secondary" })}>Cancelar</AlertDialogClose>
            <Button variant="primary" disabled={revocar.isPending} onClick={() => aRevocar && revocar.mutate(aRevocar.id)}>
              {revocar.isPending ? "Revocando…" : "Revocar clave"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
