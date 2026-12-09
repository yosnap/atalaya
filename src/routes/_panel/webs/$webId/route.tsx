import { useQuery } from "@tanstack/react-query";
import { Outlet, createFileRoute, useRouterState } from "@tanstack/react-router";
import { EditarWeb } from "@/components/webs/editar-web";
import { LogoWeb } from "@/components/webs/logo-web";
import { ErrorPanel } from "@/components/error-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { PestanasConfiguracion } from "@/components/webs/pestanas-configuracion";
import { crmdevVinculoQuery, fichaQuery } from "@/lib/queries";

export const Route = createFileRoute("/_panel/webs/$webId")({
  component: FichaLayout,
});

function FichaLayout() {
  const { webId } = Route.useParams();
  const consulta = useQuery(fichaQuery(webId));
  const vinculo = useQuery(crmdevVinculoQuery(webId));
  const web = consulta.data?.web;
  const gestor = consulta.data?.puedeGestionar === true;
  const enConfiguracion = useRouterState({ select: (st) => /\/(conexiones|modulos|colaboradores)\/?$/.test(st.location.pathname) });
  return (
    <div>
      {web ? (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <LogoWeb logo={vinculo.data?.logo ?? null} nombre={vinculo.data?.clientName ?? vinculo.data?.projectName ?? web.name} className="size-10" />
            <div className="min-w-0">
              <h1 className="text-2xl leading-tight font-semibold">{web.name}</h1>
              <p className="font-mono text-tenue">{web.domain}</p>
            </div>
          </div>
          {consulta.data?.puedeGestionar ? <EditarWeb web={web} /> : null}
        </div>
      ) : consulta.isError ? (
        <div className="mt-4">
          <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar la web" />
        </div>
      ) : (
        <Skeleton className="mt-3 h-14 w-72" role="status" aria-label="Cargando la web" />
      )}
      {web ? (
        <>
          {enConfiguracion ? <PestanasConfiguracion webId={webId} gestor={gestor} /> : null}
          <div className="mt-6">
            <Outlet />
          </div>
        </>
      ) : null}
    </div>
  );
}
