import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { CircleDot, Eye, EyeOff, Plus, Search } from "lucide-react";
import { useMemo } from "react";
import { ErrorPanel } from "@/components/error-panel";
import { ModuleChips } from "@/components/module-chips";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatearFechaHora } from "@/lib/format";
import { websQuery } from "@/lib/queries";
import { estaSinVer, parseEstado, useVistoCrudo, vistoActions } from "@/lib/seen";
import type { WebUi } from "@/shared/ui-contract";

export const Route = createFileRoute("/_panel/webs/")({
  validateSearch: (entrada: Record<string, unknown>): { buscar?: string } => ({
    buscar: typeof entrada.buscar === "string" && entrada.buscar.trim() !== "" ? entrada.buscar.slice(0, 100) : undefined,
  }),
  head: () => ({ meta: [{ title: "Webs · Atalaya" }] }),
  component: Webs,
});

function estadoDe(web: WebUi): { texto: string; fecha: string } {
  const alta = web.createdAt === web.updatedAt;
  return { texto: alta ? "Alta" : "Cambio", fecha: formatearFechaHora(web.updatedAt) };
}

function Webs() {
  const { buscar } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(websQuery());
  const visto = parseEstado(useVistoCrudo());

  const filtradas = useMemo(() => {
    const termino = buscar?.toLowerCase();
    return (consulta.data ?? []).filter((w) => !termino || w.name.toLowerCase().includes(termino) || w.domain.includes(termino));
  }, [consulta.data, buscar]);
  const sinVer = filtradas.filter((w) => estaSinVer(visto, w));
  const total = consulta.data?.length;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl leading-tight font-semibold">Webs</h1>
          <p className="mt-1 text-tenue">
            Ordenado por último cambio{total !== undefined ? ` · ${total} ${total === 1 ? "web" : "webs"}` : ""}
          </p>
        </div>
        <Link to="/webs/nueva" className={buttonVariants({ variant: "primary" })}>
          <Plus aria-hidden="true" />
          Añadir web
        </Link>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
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
        {sinVer.length > 0 ? (
          <Button variant="secondary" onClick={() => vistoActions.marcarTodas(filtradas)}>
            <Eye aria-hidden="true" />
            Marcar todas como vistas
          </Button>
        ) : null}
      </div>

      <div className="mt-6" aria-live="polite">
        {consulta.isPending ? (
          <div className="flex flex-col gap-2" role="status" aria-label="Cargando webs">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : consulta.isError ? (
          <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se han podido cargar las webs" />
        ) : total === 0 ? (
          <div className="rounded-md border border-linea bg-panel p-8 text-center">
            <p className="text-lg font-semibold">Todavía no hay webs</p>
            <p className="mt-1 text-tenue">Añade la primera para empezar a leer sus datos.</p>
            <Link to="/webs/nueva" className={buttonVariants({ variant: "primary", className: "mt-4" })}>
              <Plus aria-hidden="true" />
              Añadir web
            </Link>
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
          <>
            <TablaWebs webs={filtradas} visto={visto} />
            <BloquesWebs webs={filtradas} visto={visto} />
          </>
        )}
      </div>
    </div>
  );
}

type Visto = ReturnType<typeof parseEstado>;

function Estado({ web, sinVer }: { web: WebUi; sinVer: boolean }) {
  const { texto, fecha } = estadoDe(web);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      {sinVer ? <CircleDot className="size-4 text-ambar-texto" aria-hidden="true" /> : null}
      <span className="font-medium">{sinVer ? `${texto} sin ver` : texto}</span>
      <span className="font-mono text-xs text-tenue">{fecha}</span>
    </span>
  );
}

function AccionVista({ web }: { web: WebUi }) {
  return (
    <Button variant="ghost" size="sm" onClick={() => vistoActions.marcar(web)} aria-label={`Marcar como vista la web ${web.name}`}>
      <EyeOff aria-hidden="true" />
      Marcar como vista
    </Button>
  );
}

function TablaWebs({ webs, visto }: { webs: WebUi[]; visto: Visto }) {
  return (
    <table className="hidden w-full border-collapse text-left md:table">
      <caption className="sr-only">Webs ordenadas por último cambio</caption>
      <thead>
        <tr className="text-xs font-medium tracking-[0.06em] text-tenue uppercase">
          <th scope="col" className="px-3 py-2">Web</th>
          <th scope="col" className="px-3 py-2">Dominio</th>
          <th scope="col" className="px-3 py-2">Módulos</th>
          <th scope="col" className="px-3 py-2">Última lectura</th>
          <th scope="col" className="px-3 py-2">Estado</th>
          <th scope="col" className="px-3 py-2"><span className="sr-only">Acciones</span></th>
        </tr>
      </thead>
      <tbody>
        {webs.map((web) => {
          const sinVer = estaSinVer(visto, web);
          return (
            <tr key={web.id} className="fila-web" data-sin-ver={sinVer}>
              <th scope="row" className="px-3 py-3 font-semibold">{web.name}</th>
              <td className="px-3 py-3 font-mono text-sm">{web.domain}</td>
              <td className="px-3 py-3"><ModuleChips modules={web.modules} /></td>
              <td className="px-3 py-3 font-mono text-sm">
                {web.lastReadAt ? formatearFechaHora(web.lastReadAt) : <span className="font-sans text-tenue">Sin lecturas</span>}
              </td>
              <td className="px-3 py-3"><Estado web={web} sinVer={sinVer} /></td>
              <td className="px-3 py-3 text-right">{sinVer ? <AccionVista web={web} /> : null}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function BloquesWebs({ webs, visto }: { webs: WebUi[]; visto: Visto }) {
  return (
    <ul className="flex flex-col gap-3 md:hidden">
      {webs.map((web) => {
        const sinVer = estaSinVer(visto, web);
        return (
          <li key={web.id} className="bloque-web p-4" data-sin-ver={sinVer}>
            <p className="text-lg font-semibold">{web.name}</p>
            <p className="font-mono text-sm">{web.domain}</p>
            <dl className="mt-3 grid gap-2">
              <div>
                <dt className="text-xs font-medium tracking-[0.06em] text-tenue uppercase">Módulos</dt>
                <dd className="mt-1"><ModuleChips modules={web.modules} /></dd>
              </div>
              <div>
                <dt className="text-xs font-medium tracking-[0.06em] text-tenue uppercase">Última lectura</dt>
                <dd className="font-mono text-sm">
                  {web.lastReadAt ? formatearFechaHora(web.lastReadAt) : <span className="font-sans text-tenue">Sin lecturas</span>}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium tracking-[0.06em] text-tenue uppercase">Estado</dt>
                <dd><Estado web={web} sinVer={sinVer} /></dd>
              </div>
            </dl>
            {sinVer ? <div className="mt-2"><AccionVista web={web} /></div> : null}
          </li>
        );
      })}
    </ul>
  );
}
