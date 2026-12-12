import { useQuery } from "@tanstack/react-query";
import { Outlet, createFileRoute, useRouterState } from "@tanstack/react-router";
import { EditarWeb } from "@/components/webs/editar-web";
import { ErrorPanel } from "@/components/error-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { PestanasConfiguracion } from "@/components/webs/pestanas-configuracion";
import { AppError, unwrap } from "@/lib/app-error";
import { registrarUltimaWebEnCliente, ultimaWebRegistrada } from "@/lib/ultima-web-cliente";
import { fichaQuery } from "@/lib/queries";
import { recordarUltimaWeb } from "@/server/ui/ultima-web-functions";

export const Route = createFileRoute("/_panel/webs/$webId")({
  beforeLoad: async ({ params }) => {
    // En servidor no hay memoria entre peticiones: allí se registra siempre (el estado de módulo es de todos los usuarios).
    if (typeof window !== "undefined" && ultimaWebRegistrada() === params.webId) return;
    try {
      unwrap(await recordarUltimaWeb({ data: { siteId: params.webId } }));
      if (typeof window !== "undefined") registrarUltimaWebEnCliente(params.webId);
    } catch (error) {
      // Recordar la web es una comodidad: si falla, la web se abre igual. Sin permiso o inexistente ya lo registró el servidor.
      if (error instanceof AppError && (error.code === "sin_permiso" || error.code === "no_encontrada")) return;
      console.error("No se pudo recordar la última web.", { webId: params.webId, error });
    }
  },
  component: FichaLayout,
});

function FichaLayout() {
  const { webId } = Route.useParams();
  const consulta = useQuery(fichaQuery(webId));
  const web = consulta.data?.web;
  const gestor = consulta.data?.puedeGestionar === true;
  const enConfiguracion = useRouterState({ select: (st) => /\/(conexiones|modulos|colaboradores|configuracion)\/?$/.test(st.location.pathname) });
  return (
    <div>
      {web ? (
        <>
          <h1 className="sr-only">{web.name}</h1>
          {enConfiguracion ? (
            <div className="mb-4 flex flex-wrap items-center justify-end gap-3">
              {gestor ? <EditarWeb web={web} /> : null}
            </div>
          ) : null}
          {enConfiguracion ? <PestanasConfiguracion webId={webId} gestor={gestor} /> : null}
          <Outlet />
        </>
      ) : consulta.isError ? (
        <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar la web" />
      ) : (
        <Skeleton className="h-14 w-72" role="status" aria-label="Cargando la web" />
      )}
    </div>
  );
}
