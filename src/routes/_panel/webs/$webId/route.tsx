import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { EditarWeb } from "@/components/webs/editar-web";
import { LogoWeb } from "@/components/webs/logo-web";
import { ErrorPanel } from "@/components/error-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { buttonVariants } from "@/components/ui/button";
import { crmdevVinculoQuery, fichaQuery, modulosWebQuery } from "@/lib/queries";
import type { ModuleName } from "@/shared/modules";

export const Route = createFileRoute("/_panel/webs/$webId")({
  component: FichaLayout,
});

const PESTANA = "-mb-px inline-flex min-h-11 items-center border-b-2 border-transparent px-3 whitespace-nowrap text-tenue hover:bg-hover hover:text-texto aria-[current=page]:border-activo aria-[current=page]:font-semibold aria-[current=page]:text-texto";

function FichaLayout() {
  const { webId } = Route.useParams();
  const consulta = useQuery(fichaQuery(webId));
  const vinculo = useQuery(crmdevVinculoQuery(webId));
  const modulos = useQuery(modulosWebQuery(webId));
  const web = consulta.data?.web;
  // Módulos encendidos de la web. `null` mientras carga o si la lectura falla: entonces se muestran todas las pestañas.
  const activos = modulos.data ? new Set(modulos.data.modulos.filter((m) => m.activo).map((m) => m.modulo)) : null;
  const veo = (modulo: ModuleName) => activos === null || activos.has(modulo);
  // Navegación reducida: el colaborador solo ve Asesor, Informes e Historial, y solo lo que se le concedió.
  const gestor = consulta.data?.puedeGestionar === true;
  const permisos = new Set(consulta.data?.permisos ?? []);
  const veHistorial = gestor || permisos.has("historial");
  return (
    <div>
      <Link to="/webs" search={{ buscar: undefined }} className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-3" })}>
        <ArrowLeft aria-hidden="true" />
        Webs
      </Link>
      {web ? (
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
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
          <nav aria-label="Secciones de la web" className="mt-4 flex flex-wrap gap-x-1 gap-y-1 border-b border-linea">
            {gestor ? (
              <Link to="/webs/$webId" params={{ webId }} search={{ fuente: undefined }} activeOptions={{ exact: true }} className={PESTANA}>
                Resumen
              </Link>
            ) : null}
            {gestor ? (
              <Link to="/webs/$webId/conexiones" params={{ webId }} search={{ google: undefined }} className={PESTANA}>
                Conexiones
              </Link>
            ) : null}
            {gestor && veo("analiticas") ? (
              <>
                <Link to="/webs/$webId/analiticas" params={{ webId }} search={{ periodo: undefined, fuente: undefined, comparar: undefined }} className={PESTANA}>
                  Analíticas
                </Link>
                <Link to="/webs/$webId/etiquetas" params={{ webId }} search={{ pestana: undefined }} className={PESTANA}>
                  Etiquetas
                </Link>
                <Link to="/webs/$webId/alertas" params={{ webId }} search={{ estado: undefined }} className={PESTANA}>
                  Alertas
                </Link>
              </>
            ) : null}
            {gestor && veo("seo") ? (
              <Link to="/webs/$webId/seo" params={{ webId }} className={PESTANA}>
                SEO
              </Link>
            ) : null}
            {(gestor && veo("seo")) || permisos.has("asesor") ? (
              <Link to="/webs/$webId/asesor" params={{ webId }} search={{ hilo: undefined }} className={PESTANA}>
                Asesor
              </Link>
            ) : null}
            {gestor && veo("campanas") ? (
              <Link to="/webs/$webId/campanas" params={{ webId }} search={{ rango: undefined, orden: undefined, pagina: undefined }} className={PESTANA}>
                Campañas
              </Link>
            ) : null}
            <Link to="/webs/$webId/informes" params={{ webId }} className={PESTANA}>
              Informes
            </Link>
            {veHistorial ? (
              <Link to="/webs/$webId/historial" params={{ webId }} search={{ estado: undefined, desde: undefined, hasta: undefined }} className={PESTANA}>
                Historial
              </Link>
            ) : null}
            {gestor && veo("analiticas") ? (
              <>
                <Link to="/webs/$webId/objetivos" params={{ webId }} className={PESTANA}>
                  Objetivos
                </Link>
                <Link to="/webs/$webId/anotaciones" params={{ webId }} className={PESTANA}>
                  Anotaciones
                </Link>
              </>
            ) : null}
            {gestor ? (
              <Link to="/webs/$webId/modulos" params={{ webId }} className={PESTANA}>
                Módulos
              </Link>
            ) : null}
            {consulta.data?.puedeGestionar ? (
              <Link to="/webs/$webId/colaboradores" params={{ webId }} className={PESTANA}>
                Colaboradores
              </Link>
            ) : null}
          </nav>
          <div className="mt-6">
            <Outlet />
          </div>
        </>
      ) : null}
    </div>
  );
}
