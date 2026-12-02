import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { Copy, Link2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Confirmar } from "@/components/alertas/confirmar";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { ErrorPanel } from "@/components/error-panel";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { unwrap } from "@/lib/app-error";
import { formatearFechaHora } from "@/lib/format";
import { enlaceInformeQuery } from "@/lib/queries";
import { emitirEnlaceInforme, revocarEnlaceInforme } from "@/server/ui/informes-functions";

interface Propiedades {
  siteId: string;
  reportId: string;
  puedeGestionar: boolean;
}

/** Enlace de marca blanca del informe: se emite, se regenera y se revoca; la URL completa se ve una sola vez. */
export function LinkPanel({ siteId, reportId, puedeGestionar }: Propiedades) {
  const cliente = useQueryClient();
  const consulta = useQuery(enlaceInformeQuery(siteId, reportId));
  const refrescar = () => cliente.invalidateQueries({ queryKey: ["informe", siteId, reportId, "enlace"] });

  const emitir = useMutation({
    mutationFn: async () => unwrap(await emitirEnlaceInforme({ data: { siteId, reportId } })),
    onSuccess: () => {
      toast.success("Enlace emitido. Cópialo ahora: no se volverá a mostrar.");
      return refrescar();
    },
    onError: (e) => toast.error(aErrorDeFormulario(e, "No hemos podido emitir el enlace. Inténtalo de nuevo.")?.general ?? "No hemos podido emitir el enlace."),
  });
  const revocar = useMutation({
    mutationFn: async () => unwrap(await revocarEnlaceInforme({ data: { siteId, reportId } })),
    onSuccess: () => {
      emitir.reset();
      toast.success("Enlace revocado. Deja de funcionar y se cierran sus sesiones.");
      return refrescar();
    },
    onError: (e) => toast.error(aErrorDeFormulario(e, "No hemos podido revocar el enlace. Inténtalo de nuevo.")?.general ?? "No hemos podido revocar el enlace."),
  });

  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando el enlace</span>
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar el enlace" />;

  const info = consulta.data;
  const emitido = emitir.data;
  const copiar = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Enlace copiado.");
    } catch {
      toast.error("No se ha podido copiar. Selecciona el enlace y cópialo a mano.");
    }
  };
  const pendiente = emitir.isPending || revocar.isPending;

  return (
    <section aria-labelledby="titulo-enlace" className="flex max-w-xl flex-col gap-4">
      <div>
        <h3 id="titulo-enlace" className="text-base font-semibold">Enlace para el cliente</h3>
        <p className="mt-1 text-tenue">El cliente abre el informe con este enlace y un código de un solo uso que recibe por correo. El enlace caduca a los 90 días.</p>
      </div>

      {emitido ? (
        <div className="flex flex-col gap-2 rounded-md border border-linea-fuerte bg-panel p-3">
          <label htmlFor="enlace-emitido" className="font-medium">Enlace nuevo (solo se muestra ahora)</label>
          <div className="flex flex-wrap gap-2">
            <Input id="enlace-emitido" readOnly value={emitido.url} className="min-w-0 flex-1" onFocus={(ev) => ev.currentTarget.select()} />
            <Button type="button" variant="secondary" onClick={() => void copiar(emitido.url)}>
              <Copy aria-hidden="true" />
              Copiar enlace
            </Button>
          </div>
        </div>
      ) : null}

      {info.activo && info.expiresAt ? (
        <p>
          Hay un enlace activo. Caduca el <strong>{formatearFechaHora(info.expiresAt, "Europe/Madrid")}</strong> (hora de Madrid).
          {emitido ? "" : " Por seguridad, no se puede volver a ver; si lo has perdido, regenera uno."}
        </p>
      ) : (
        <p className="text-tenue">Este informe no tiene ningún enlace activo.</p>
      )}

      {puedeGestionar ? (
        <div className="flex flex-wrap gap-2">
          {info.activo ? (
            <>
              <Confirmar
                etiqueta="Regenerar enlace"
                titulo="¿Regenerar el enlace?"
                descripcion="El enlace actual dejará de funcionar y se cerrarán sus sesiones. Tendrás que enviar el nuevo al cliente."
                accion="Regenerar"
                icono={<Link2 aria-hidden="true" />}
                pendiente={pendiente}
                onConfirmar={() => emitir.mutate()}
              />
              <Confirmar
                etiqueta="Revocar enlace"
                titulo="¿Revocar el enlace?"
                descripcion="El enlace dejará de funcionar de inmediato y se cerrarán sus sesiones. Puedes emitir otro cuando quieras."
                accion="Revocar"
                icono={<Trash2 aria-hidden="true" />}
                pendiente={pendiente}
                onConfirmar={() => revocar.mutate()}
              />
            </>
          ) : (
            <Button type="button" disabled={pendiente} onClick={() => emitir.mutate()}>
              <Link2 aria-hidden="true" />
              Emitir enlace
            </Button>
          )}
        </div>
      ) : (
        <InlineNotice nivel="info">Solo el propietario y los administradores pueden emitir o revocar el enlace.</InlineNotice>
      )}
    </section>
  );
}
