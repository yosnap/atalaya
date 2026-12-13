import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { InlineNotice } from "@/components/inline-notice";
import { ErrorPanel } from "@/components/error-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { unwrap } from "@/lib/app-error";
import { getModulosWeb, setModuloWeb, type ModulosUi } from "@/server/ui/modulos-functions";

/**
 * Los tres módulos de una web. Un módulo solo lee si está encendido en el espacio y en la web; aquí se explica eso
 * en lugar de esconderlo, y al encender uno se enciende también el del espacio.
 */
export function ModulosWeb({ siteId }: { siteId: string }) {
  const cliente = useQueryClient();
  const consulta = useQuery({ queryKey: ["modulos", siteId], queryFn: async () => unwrap(await getModulosWeb({ data: { siteId } })) });
  const cambio = useMutation({
    mutationFn: async (valores: { modulo: ModulosUi["modulos"][number]["modulo"]; activo: boolean }) => unwrap(await setModuloWeb({ data: { siteId, ...valores } })),
    onSuccess: async (_r, valores) => {
      toast.success(valores.activo ? "Módulo encendido en esta web." : "Módulo apagado en esta web.");
      await cliente.invalidateQueries({ queryKey: ["modulos", siteId] });
      await cliente.invalidateQueries();
    },
    onError: () => toast.error("No hemos podido cambiar el módulo. Inténtalo de nuevo."),
  });

  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando los módulos</span>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se han podido cargar los módulos" />;

  const datos = consulta.data;
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <h2 className="text-lg font-semibold">Módulos de esta web</h2>
        <p className="mt-1 text-tenue">
          Un módulo solo lee datos si está encendido <strong>en el espacio y en la web</strong>. Al encenderlo aquí se enciende también en el espacio; al
          apagarlo aquí, las demás webs siguen como estaban. Las funciones de pago del SEO (posiciones, auditoría, competidores, backlinks) se encienden una a una en{" "}
          <Link to="/webs/$webId/configuracion" params={{ webId: siteId }} search={{ pestana: "consumo" } as never} className="underline">
            Configuración, pestaña Consumo
          </Link>
          .
        </p>
      </div>
      {datos.puedeGestionar ? null : <InlineNotice nivel="info">Tu rol permite ver esta pantalla, pero solo el propietario y los administradores pueden encender módulos.</InlineNotice>}
      <ul className="flex flex-col">
        {datos.modulos.map((m) => {
          const id = `modulo-${m.modulo}`;
          return (
            <li key={m.modulo} className="flex items-start justify-between gap-4 border-b border-linea py-4 first:border-t">
              <div className="flex flex-col gap-1">
                <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
                  <Checkbox
                    id={id}
                    checked={m.activo}
                    disabled={!datos.puedeGestionar || cambio.isPending}
                    onCheckedChange={(valor) => cambio.mutate({ modulo: m.modulo, activo: valor === true })}
                  />
                  {m.nombre}
                  {cambio.isPending && cambio.variables?.modulo === m.modulo ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                </label>
                <p className="pl-7 text-sm text-tenue">{m.descripcion}</p>
                {m.activo ? null : m.web && !m.espacio ? (
                  <p className="pl-7 text-sm text-error">Encendido en esta web pero apagado en el espacio: no lee nada hasta encenderlo aquí.</p>
                ) : null}
              </div>
              <span className="shrink-0 pt-0.5 text-sm text-tenue">{m.activo ? "Encendido" : "Apagado"}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
