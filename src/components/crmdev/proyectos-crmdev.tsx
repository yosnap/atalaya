import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { InlineNotice } from "@/components/inline-notice";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { crmdevEstadoQuery, crmdevListadoQuery, crmdevProyectosVinculadosQuery } from "@/lib/queries";

/**
 * Proyectos de CRMDev con su web de Atalaya, si la tienen. Con la cuenta ausente o apagada no se hace
 * ninguna petición; con CRMDev caído se avisa y no se enseña la última lista como si fuera actual.
 */
export function ProyectosCrmdev() {
  const estado = useQuery(crmdevEstadoQuery());
  const activo = estado.data?.configurada === true && estado.data.enabled;
  const listado = useQuery({ ...crmdevListadoQuery(), enabled: activo });
  const vinculadas = useQuery({ ...crmdevProyectosVinculadosQuery(), enabled: activo });

  if (estado.isPending) return <Skeleton className="h-24 w-full" role="status" aria-label="Cargando CRMDev" />;
  if (estado.isError) return null;
  if (!estado.data.configurada) {
    return <InlineNotice nivel="info" title="Primero conecta CRMDev">Configura la dirección y la clave de arriba para ver aquí los proyectos de CRMDev y crear webs a partir de ellos.</InlineNotice>;
  }
  if (!estado.data.enabled) {
    return <InlineNotice nivel="info" title="CRMDev está apagado">Atalaya no le hace peticiones. Enciéndelo para ver sus proyectos.</InlineNotice>;
  }
  if (listado.isPending) {
    return (
      <div className="flex flex-col gap-2" role="status" aria-label="Cargando proyectos de CRMDev">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}
      </div>
    );
  }
  if (listado.isError) {
    return (
      <InlineNotice nivel="aviso" title="CRMDev no responde">
        No hemos podido leer los proyectos y no mostramos datos antiguos como si fueran actuales. Inténtalo de nuevo en unos minutos.
        <button type="button" className="ml-2 inline-flex min-h-11 cursor-pointer items-center underline underline-offset-4" onClick={() => void listado.refetch()}>Reintentar</button>
      </InlineNotice>
    );
  }

  const { clientes, proyectos, posiblesMas } = listado.data;
  const webDe = (id: string) => vinculadas.data?.find((v) => v.projectId === id);
  const clienteDe = (id: string | null) => clientes.find((c) => c.id === id)?.name;

  return (
    <section aria-labelledby="t-proyectos-crmdev" className="flex flex-col gap-4">
      <h2 id="t-proyectos-crmdev" className="text-base font-semibold">Proyectos de CRMDev</h2>
      {posiblesMas ? <InlineNotice nivel="aviso">La lista de CRMDev llega al máximo de 200 resultados: puede haber más proyectos que no aparecen aquí.</InlineNotice> : null}
      {vinculadas.isError ? <InlineNotice nivel="aviso">No se han podido leer las webs vinculadas, así que no se indica cuáles lo están.</InlineNotice> : null}
      {proyectos.length === 0 ? (
        <div className="rounded-md border border-linea bg-panel p-8 text-center">
          <p className="text-lg font-semibold">CRMDev no tiene proyectos</p>
          <p className="mt-1 text-tenue">Cuando crees proyectos en CRMDev aparecerán aquí para crear sus webs.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {proyectos.map((p) => {
            const web = webDe(p.id);
            return (
              <li key={p.id} data-testid="proyecto-crmdev" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-linea bg-panel p-4">
                <div className="min-w-0">
                  <p className="font-semibold">{p.name}</p>
                  <p className="text-sm text-tenue">
                    {clienteDe(p.clientId) ?? "Sin cliente"} · {p.status ?? "Sin estado"}
                  </p>
                </div>
                {vinculadas.isError ? null : web ? (
                  <p>
                    Vinculado a{" "}
                    <Link to="/webs/$webId" params={{ webId: web.siteId }} search={{ fuente: undefined }} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">{web.siteName}</Link>
                  </p>
                ) : vinculadas.isPending ? null : (
                  <Link to="/webs/nueva" search={{ cliente: p.clientId ?? undefined, proyecto: p.id }} className={buttonVariants({ variant: "secondary" })}>
                    <Plus aria-hidden="true" />
                    Crear web
                    <span className="sr-only"> para {p.name}</span>
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
