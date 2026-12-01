import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { unwrap } from "@/lib/app-error";
import { desvincularProyectoClarity } from "@/server/ui/clarity-functions";
import { desvincularZonaCloudflare } from "@/server/ui/cloudflare-functions";
import { desvincularRecursoGoogle } from "@/server/ui/google-functions";
import { ETIQUETA_FUENTE } from "@/shared/ui-contract";
import { aErrorDeFormulario } from "./errores";

/** Desvincular con confirmación; las métricas ya leídas se conservan. */
export function Desvincular({ siteId, connectionId, source }: { siteId: string; connectionId: string; source: string }) {
  const cliente = useQueryClient();
  const [abierto, setAbierto] = useState(false);
  const nombre = ETIQUETA_FUENTE[source] ?? source;
  const quitar = useMutation({
    mutationFn: async () => {
      if (source === "cloudflare") return unwrap(await desvincularZonaCloudflare({ data: { connectionId } }));
      if (source === "clarity") return unwrap(await desvincularProyectoClarity({ data: { connectionId } }));
      return unwrap(await desvincularRecursoGoogle({ data: { connectionId } }));
    },
    onSuccess: async () => {
      setAbierto(false);
      toast.success(`${nombre} desvinculado. Las métricas ya leídas se conservan.`);
      await Promise.all([cliente.invalidateQueries({ queryKey: ["conexiones", siteId] }), cliente.invalidateQueries({ queryKey: ["ficha", siteId] }), cliente.invalidateQueries({ queryKey: ["webs"] })]);
    },
    onError: (e) => {
      setAbierto(false);
      aErrorDeFormulario(e, `No hemos podido desvincular ${nombre}. Inténtalo de nuevo.`);
    },
  });
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setAbierto(true)} aria-label={`Desvincular ${nombre}`}>
        Desvincular
      </Button>
      <AlertDialog open={abierto} onOpenChange={setAbierto}>
        <AlertDialogContent>
          <AlertDialogTitle>¿Desvincular {nombre}?</AlertDialogTitle>
          <AlertDialogDescription>Dejará de leerse esta fuente en esta web. Las métricas que ya se leyeron se conservan.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="secondary" />}>Cancelar</AlertDialogClose>
            <Button disabled={quitar.isPending} onClick={() => quitar.mutate()}>
              {quitar.isPending ? "Desvinculando…" : "Desvincular"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
