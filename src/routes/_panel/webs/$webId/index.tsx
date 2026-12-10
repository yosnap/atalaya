import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, redirect, useNavigate } from "@tanstack/react-router";
import { BellRing, Plug } from "lucide-react";
import { ErrorPanel } from "@/components/error-panel";
import { ColumnaFuentes } from "@/components/escrutinio/barra-escrutado";
import { Dato } from "@/components/panel/tarjeta";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { buttonVariants } from "@/components/ui/button";
import { formatearFechaHora } from "@/lib/format";
import { crmdevVinculoQuery, fichaQuery } from "@/lib/queries";
import { CONNECTION_SOURCES } from "@/shared/connection-sources";
import { ETIQUETA_ALERTA, ETIQUETA_FUENTE } from "@/shared/ui-contract";

export const Route = createFileRoute("/_panel/webs/$webId/")({
  validateSearch: (entrada: Record<string, unknown>): { fuente?: string } => ({
    fuente: typeof entrada.fuente === "string" && (CONNECTION_SOURCES as readonly string[]).includes(entrada.fuente) ? entrada.fuente : undefined,
  }),
  beforeLoad: async ({ context, params }) => {
    // El Resumen es analíticas: el colaborador no lo ve y se le lleva a su primera pestaña concedida.
    const ficha = await context.queryClient.fetchQuery(fichaQuery(params.webId));
    if (ficha.puedeGestionar) return;
    const permisos = new Set(ficha.permisos ?? []);
    // Sin ningún permiso concedido no hay a dónde llevarle: llevarle a `/` volvería aquí en bucle.
    if (!["asesor", "informes", "historial"].some((p) => permisos.has(p))) throw notFound();
    const destino = permisos.has("asesor")
      ? "/webs/$webId/asesor"
      : permisos.has("informes")
        ? "/webs/$webId/informes"
        : "/webs/$webId/historial";
    throw redirect({ to: destino, params: { webId: params.webId } });
  },
  head: () => ({ meta: [{ title: "Resumen de la web · Atalaya" }] }),
  component: Resumen,
});

const numero = new Intl.NumberFormat("es-ES");

function Resumen() {
  const { webId } = Route.useParams();
  const { fuente } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(fichaQuery(webId));
  const vinculo = useQuery(crmdevVinculoQuery(webId));

  if (consulta.isPending) return <Skeleton className="h-40 w-full" role="status" aria-label="Cargando el resumen" />;
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar el resumen" />;
  const ficha = consulta.data;
  const kpis = ficha.kpis.filter((k) => !fuente || k.source === fuente);
  const fuentesConKpi = [...new Set(ficha.kpis.map((k) => k.source))];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="sr-only">Resumen de {ficha.web.name}</h1>
      {vinculo.data ? (
        <div className="flex items-center gap-2 text-tenue" data-testid="ficha-crmdev">
          <p>
            CRMDev: <span className="font-medium text-texto">{vinculo.data.projectName ?? vinculo.data.projectId}</span>
            {vinculo.data.clientName ? <> · {vinculo.data.clientName}</> : null}
            {vinculo.data.nameAt ? <>, nombre leído el {formatearFechaHora(vinculo.data.nameAt, "Europe/Madrid")}</> : null}
          </p>
        </div>
      ) : null}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]" data-testid="resumen-rejilla">
      <div className="flex min-w-0 flex-col gap-6">
      <section aria-labelledby="titulo-kpis">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="titulo-kpis" className="text-base font-semibold">Últimos 30 días</h2>
            <p className="text-tenue">Del {ficha.desde} al {ficha.hasta}, día completo de cada fuente.</p>
          </div>
          {fuentesConKpi.length > 1 ? (
            <div className="w-56">
              <Select
                aria-label="Filtrar por fuente"
                value={fuente ?? "todas"}
                onValueChange={(v) => void navigate({ search: { fuente: v === "todas" ? undefined : v }, replace: true })}
                options={[{ value: "todas", label: "Todas las fuentes" }, ...fuentesConKpi.map((f) => ({ value: f, label: ETIQUETA_FUENTE[f] ?? f }))]}
              />
            </div>
          ) : null}
        </div>
        {kpis.length === 0 ? (
          <div className="mt-4 tarjeta p-8 text-center">
            <p className="text-lg font-semibold">Todavía no hay datos que mostrar</p>
            <p className="mt-1 text-tenue">Conecta una fuente o espera a la próxima lectura diaria para ver cifras reales de esta web.</p>
            <Link to="/webs/$webId/conexiones" params={{ webId }} search={{ google: undefined }} className={buttonVariants({ variant: "secondary", className: "mt-4" })}>
              <Plug aria-hidden="true" />
              Ir a Conexiones
            </Link>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="resumen-kpis">
            {kpis.map((k) => (
              <div key={k.id} className="tarjeta">
                <Dato
                  rotulo={`${k.nombre} · ${ETIQUETA_FUENTE[k.source] ?? k.source}`}
                  cifra={numero.format(k.valor)}
                  detalle={`Día según ${k.baseDia}`}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="titulo-alertas">
        <h2 id="titulo-alertas" className="text-base font-semibold">Alertas abiertas</h2>
        {ficha.alertas.length === 0 ? (
          <p className="mt-2 text-tenue">No hay alertas abiertas.</p>
        ) : (
          <ul className="mt-3 divide-y divide-linea tarjeta">
            {ficha.alertas.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 p-3" data-sin-ver={!a.seen}>
                <BellRing className={a.seen ? "size-4 text-tenue" : "size-4 text-ambar-texto"} aria-hidden="true" />
                <span className="font-medium">{ETIQUETA_ALERTA[a.code] ?? a.code}</span>
                {a.seen ? null : <span className="text-sm font-medium">Sin ver</span>}
                <span className="font-mono text-sm text-tenue">{formatearFechaHora(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
      <ColumnaFuentes fuentes={ficha.fuentes} desde={ficha.desde} hasta={ficha.hasta} />
      </div>
    </div>
  );
}
