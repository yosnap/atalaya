import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Plus, Search } from "lucide-react";
import { useMemo } from "react";
import { ErrorPanel } from "@/components/error-panel";
import { Tarjeta } from "@/components/panel/tarjeta";
import { TablaWebs } from "@/components/webs/tabla-webs";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { espacioQuery, websQuery } from "@/lib/queries";

export const Route = createFileRoute("/_panel/webs/")({
  validateSearch: (entrada: Record<string, unknown>): { buscar?: string } => ({
    buscar: typeof entrada.buscar === "string" && entrada.buscar.trim() !== "" ? entrada.buscar.slice(0, 100) : undefined,
  }),
  head: () => ({ meta: [{ title: "Webs · Atalaya" }] }),
  component: Webs,
});

function Webs() {
  const { buscar } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { data: espacio } = useQuery(espacioQuery());
  const workspaceId = espacio?.workspaceId ?? "";
  // Sin webs el colaborador necesita un mensaje propio: no puede añadir webs ni ver las de CRMDev.
  const esGestor = espacio?.esGestor ?? true;
  const consulta = useQuery({ ...websQuery(workspaceId), enabled: workspaceId !== "" });

  const filtradas = useMemo(() => {
    const termino = buscar?.toLowerCase();
    return (consulta.data ?? []).filter((w) => !termino || w.name.toLowerCase().includes(termino) || w.domain.includes(termino));
  }, [consulta.data, buscar]);
  const total = consulta.data?.length;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl leading-tight font-semibold">Webs</h1>
          <p className="mt-1 text-tenue">{total === undefined ? "Cargando…" : `${total} ${total === 1 ? "web vigilada" : "webs vigiladas"}`}</p>
        </div>
        {esGestor ? (
          <Link to="/webs/nueva" className={buttonVariants({ variant: "primary" })}>
            <Plus aria-hidden="true" />
            Añadir web
          </Link>
        ) : null}
      </div>

      {total !== undefined && total > 0 ? (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-[340px]">
            <label htmlFor="buscar" className="sr-only">
              Buscar webs por nombre o dominio
            </label>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-tenue" aria-hidden="true" />
            <Input
              id="buscar"
              type="search"
              placeholder="Buscar por nombre o dominio"
              className="pl-9"
              autoCapitalize="off"
              autoCorrect="off"
              value={buscar ?? ""}
              onChange={(e) =>
                void navigate({ search: { buscar: e.target.value.trim() === "" ? undefined : e.target.value }, replace: true })
              }
            />
          </div>
        </div>
      ) : null}

      <div className="mt-3" aria-live="polite">
        {consulta.isPending ? (
          <div className="flex flex-col gap-2" role="status" aria-label="Cargando webs">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : consulta.isError ? (
          <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se han podido cargar las webs" />
        ) : total === 0 && esGestor ? (
          <div className="rounded-md border border-linea bg-panel p-8 text-center">
            <p className="text-lg font-semibold">Todavía no hay webs</p>
            <p className="mt-1 text-tenue">Usa el botón «Añadir web» de la cabecera para empezar a leer sus datos.</p>
            <p className="mt-1 text-tenue">
              También puedes crearlas desde los proyectos de CRMDev:{" "}
              <Link to="/integraciones/crmdev" className="underline underline-offset-4">ver proyectos de CRMDev</Link>.
            </p>
          </div>
        ) : total === 0 ? (
          <div className="rounded-md border border-linea bg-panel p-8 text-center">
            <p className="text-lg font-semibold">No tienes ninguna web asignada</p>
            <p className="mt-1 text-tenue">
              Un administrador del espacio debe invitarte a colaborar en una web. Cuando lo haga, aparecerá aquí.
            </p>
          </div>
        ) : filtradas.length === 0 ? (
          <div className="rounded-md border border-linea bg-panel p-8 text-center">
            <p className="text-lg font-semibold">Sin resultados</p>
            <p className="mt-1 text-tenue">Ninguna web coincide con «{buscar}». Prueba con otro nombre o dominio.</p>
            <Button variant="secondary" className="mt-4" onClick={() => void navigate({ search: { buscar: undefined } })}>
              Quitar la búsqueda
            </Button>
          </div>
        ) : (
          <Tarjeta titulo={`${total} ${total === 1 ? "web" : "webs"}`} detalle="Ordenadas por último cambio">
            <TablaWebs webs={filtradas} />
          </Tarjeta>
        )}
      </div>
    </div>
  );
}
