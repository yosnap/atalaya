import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { BellRing, Check, CircleDot, Plus, Search } from "lucide-react";
import { useMemo } from "react";
import { ErrorPanel } from "@/components/error-panel";
import { ModuleChips } from "@/components/module-chips";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatearFechaHora } from "@/lib/format";
import { espacioQuery, websQuery } from "@/lib/queries";
import { estaSinVer, parseEstado, useVistoCrudo, vistoActions } from "@/lib/seen";
import type { EstadoWebUi, WebUi } from "@/shared/ui-contract";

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
  const { data: espacio } = useQuery(espacioQuery());
  const workspaceId = espacio?.workspaceId ?? "";
  const consulta = useQuery({ ...websQuery(workspaceId), enabled: workspaceId !== "" });
  const visto = parseEstado(useVistoCrudo(workspaceId));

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

      {total !== undefined && total > 0 ? (
        <div className="mt-6 flex flex-wrap items-center gap-3">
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
          {sinVer.length > 0 ? (
            <Button variant="secondary" onClick={() => vistoActions.marcarTodas(workspaceId, filtradas)}>
              <Check aria-hidden="true" />
              Marcar todas como vistas
            </Button>
          ) : null}
        </div>
      ) : null}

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
            <p className="mt-1 text-tenue">Usa el botón «Añadir web» de la cabecera para empezar a leer sus datos.</p>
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

const TEXTO_ESTADO: Record<EstadoWebUi, string> = {
  al_dia: "Al día",
  desfasado: "Desfasado",
  sin_datos: "Sin datos",
  error: "Con error",
  desconectada: "Desconectada",
  sin_fuentes: "Sin fuentes",
};

function Lectura({ web }: { web: WebUi }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <span className="font-medium">{TEXTO_ESTADO[web.estado]}</span>
      {web.alertasSinVer > 0 ? (
        <span className="inline-flex items-center gap-1 text-sm font-medium text-ambar-texto">
          <BellRing className="size-4" aria-hidden="true" />
          {web.alertasSinVer} {web.alertasSinVer === 1 ? "alerta sin ver" : "alertas sin ver"}
        </span>
      ) : null}
    </span>
  );
}

function Estado({ web, sinVer }: { web: WebUi; sinVer: boolean }) {
  const { texto, fecha } = estadoDe(web);
  return (
    <span className="inline-flex items-center gap-x-2">
      {sinVer ? <CircleDot className="size-4 text-ambar-texto" aria-hidden="true" /> : null}
      <span className="font-medium">{sinVer ? `${texto} sin ver` : texto}</span>
      <span className="font-mono text-xs text-tenue">{fecha}</span>
    </span>
  );
}

function AccionVista({ web }: { web: WebUi }) {
  const { data: espacio } = useQuery(espacioQuery());
  return (
    <Button variant="ghost" size="sm" disabled={!espacio} onClick={() => espacio && vistoActions.marcar(espacio.workspaceId, web)} aria-label={`Marcar como vista la web ${web.name}`} title="Marcar como vista">
      <Check aria-hidden="true" />
      <span className="md:sr-only">Marcar como vista</span>
    </Button>
  );
}

function TablaWebs({ webs, visto }: { webs: WebUi[]; visto: Visto }) {
  return (
    <div className="hidden overflow-x-auto rounded-md border border-linea bg-panel md:block">
    <table className="w-full border-collapse text-left">
      <caption className="sr-only">Webs ordenadas por último cambio</caption>
      <thead>
        <tr className="h-9 text-xs font-medium tracking-[0.08em] text-tenue uppercase">
          <th scope="col" className="border-b border-linea-fuerte px-3 whitespace-nowrap">Web</th>
          <th scope="col" className="border-b border-linea-fuerte px-3 whitespace-nowrap">Dominio</th>
          <th scope="col" className="border-b border-linea-fuerte px-3 whitespace-nowrap">Módulos</th>
          <th scope="col" className="border-b border-linea-fuerte px-3 whitespace-nowrap">Última lectura</th>
          <th scope="col" className="border-b border-linea-fuerte px-3 whitespace-nowrap">Lectura</th>
          <th scope="col" className="border-b border-linea-fuerte px-3 whitespace-nowrap">Cambio</th>
          <th scope="col" className="border-b border-linea-fuerte px-3 whitespace-nowrap"><span className="sr-only">Acciones</span></th>
        </tr>
      </thead>
      <tbody>
        {webs.map((web) => {
          const sinVer = estaSinVer(visto, web);
          return (
            <tr key={web.id} className="fila-web h-11" data-sin-ver={sinVer}>
              <th scope="row" className="px-3 font-semibold whitespace-nowrap">
                <Link to="/webs/$webId" params={{ webId: web.id }} search={{ fuente: undefined }} className="block max-w-32 truncate underline-offset-4 hover:underline xl:max-w-48" title={web.name}>{web.name}</Link>
              </th>
              <td className="px-3 font-mono text-sm whitespace-nowrap">
                <span className="block max-w-36 truncate xl:max-w-60" title={web.domain}>{web.domain}</span>
              </td>
              <td className="px-3"><ModuleChips modules={web.modules} enUnaLinea /></td>
              <td className="px-3 font-mono text-sm whitespace-nowrap">
                {web.lastReadAt ? formatearFechaHora(web.lastReadAt) : <span className="font-sans text-tenue">Sin lecturas</span>}
              </td>
              <td className="px-3 whitespace-nowrap"><Lectura web={web} /></td>
              <td className="px-3 whitespace-nowrap"><Estado web={web} sinVer={sinVer} /></td>
              <td className="px-3 text-right whitespace-nowrap">{sinVer ? <AccionVista web={web} /> : null}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
    </div>
  );
}

function BloquesWebs({ webs, visto }: { webs: WebUi[]; visto: Visto }) {
  return (
    <ul className="flex flex-col gap-3 md:hidden">
      {webs.map((web) => {
        const sinVer = estaSinVer(visto, web);
        return (
          <li key={web.id} className="bloque-web p-4" data-sin-ver={sinVer}>
            <p className="text-lg font-semibold"><Link to="/webs/$webId" params={{ webId: web.id }} search={{ fuente: undefined }} className="underline-offset-4 hover:underline">{web.name}</Link></p>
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
                <dt className="text-xs font-medium tracking-[0.06em] text-tenue uppercase">Lectura</dt>
                <dd><Lectura web={web} /></dd>
              </div>
              <div>
                <dt className="text-xs font-medium tracking-[0.06em] text-tenue uppercase">Cambio</dt>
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
