import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { BellRing, Plug } from "lucide-react";
import { ErrorPanel } from "@/components/error-panel";
import { FreshnessBadge } from "@/components/freshness-badge";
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
    <div className="flex flex-col gap-8">
      {vinculo.data ? (
        <p className="text-tenue" data-testid="ficha-crmdev">
          CRMDev: <span className="font-medium text-texto">{vinculo.data.projectName ?? vinculo.data.projectId}</span>
          {vinculo.data.clientName ? <> · {vinculo.data.clientName}</> : null}
          {vinculo.data.nameAt ? <>, nombre leído el {formatearFechaHora(vinculo.data.nameAt, "Europe/Madrid")}</> : null}
        </p>
      ) : null}
      <section aria-labelledby="titulo-kpis">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="titulo-kpis" className="text-xl font-semibold">Últimos 30 días</h2>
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
          <div className="mt-4 rounded-md border border-linea bg-panel p-8 text-center">
            <p className="text-lg font-semibold">Todavía no hay datos que mostrar</p>
            <p className="mt-1 text-tenue">Conecta una fuente o espera a la próxima lectura diaria para ver cifras reales de esta web.</p>
            <Link to="/webs/$webId/conexiones" params={{ webId }} search={{ google: undefined }} className={buttonVariants({ variant: "secondary", className: "mt-4" })}>
              <Plug aria-hidden="true" />
              Ir a Conexiones
            </Link>
          </div>
        ) : (
          <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {kpis.map((k) => (
              <div key={k.id} className="rounded-md border border-linea bg-panel p-4">
                <dt className="text-sm text-tenue">{k.nombre} <span className="sr-only">de {ETIQUETA_FUENTE[k.source] ?? k.source}</span></dt>
                <dd className="mt-1 font-mono text-3xl font-semibold">{numero.format(k.valor)}</dd>
                <dd className="text-xs text-tenue">{ETIQUETA_FUENTE[k.source] ?? k.source}, día según {k.baseDia}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section aria-labelledby="titulo-frescura">
        <h2 id="titulo-frescura" className="text-xl font-semibold">Estado de las fuentes</h2>
        {ficha.fuentes.length === 0 ? (
          <p className="mt-2 text-tenue">Esta web no tiene fuentes conectadas.</p>
        ) : (
          <ul className="mt-3 divide-y divide-linea rounded-md border border-linea bg-panel">
            {ficha.fuentes.map((f) => (
              <li key={f.connectionId} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div>
                  <p className="font-medium">{ETIQUETA_FUENTE[f.source] ?? f.source}</p>
                  {f.label ? <p className="font-mono text-sm text-tenue">{f.label}</p> : null}
                </div>
                <FreshnessBadge estado={f.estado} ultimoDia={f.ultimoDia} ultimaLecturaOk={f.ultimaLecturaOk} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="titulo-alertas">
        <h2 id="titulo-alertas" className="text-xl font-semibold">Alertas abiertas</h2>
        {ficha.alertas.length === 0 ? (
          <p className="mt-2 text-tenue">No hay alertas abiertas.</p>
        ) : (
          <ul className="mt-3 divide-y divide-linea rounded-md border border-linea bg-panel">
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
  );
}
