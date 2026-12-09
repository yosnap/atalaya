import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { UseQueryResult } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { ErrorPanel } from "@/components/error-panel";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { unwrap } from "@/lib/app-error";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { seguirConsulta, type ConsultasSeoUi } from "@/server/ui/seo-functions";
import { CONSULTAS_ORDENES, slugDePalabra, slugsDePalabras, type BusquedaConsultasSeo } from "@/shared/seo-ui";
import { EstadoVacio } from "./dato";
import { formatearDecimal, formatearEntero } from "./formato";

const ETIQUETAS_ORDEN: Record<(typeof CONSULTAS_ORDENES)[number], string> = {
  clics: "Más clics",
  impresiones: "Más impresiones",
  posicion: "Mejor posición",
};

/** Seguir una consulta: el aviso dice qué pasó con esa fila (añadida, ya estaba, tope o inválida). */
function useSeguirConsulta(siteId: string) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: async (consulta: string) => unwrap(await seguirConsulta({ data: { siteId, consulta } })),
    onSuccess: async (r) => {
      const linea = r.linea;
      const defecto = "No hemos podido seguir la consulta. Inténtalo de nuevo.";
      if (linea.status === "añadida") toast.success(`«${linea.text}» añadida al seguimiento.`);
      else if (linea.status === "reactivada") toast.success(`«${linea.text}» estaba desactivada y vuelve al seguimiento.`);
      else if (linea.status === "duplicada") toast.info(linea.message ?? "Esa consulta ya estaba en el seguimiento.");
      else toast.warning(linea.message ?? defecto);
      await cliente.invalidateQueries({ queryKey: ["seo", siteId] });
    },
    // La sesión caducada la atiende el punto único; el resto llega como aviso.
    onError: (e) => void aErrorDeFormulario(e, "No hemos podido seguir la consulta. Inténtalo de nuevo."),
  });
}

type FilaConsulta = ConsultasSeoUi["filas"][number];

function TablaConsultas({ siteId, filas, slugs, deshabilitado }: { siteId: string; filas: FilaConsulta[]; slugs: Map<string, string>; deshabilitado: boolean }) {
  const { mutate, isPending } = useSeguirConsulta(siteId);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <caption className="sr-only">Consultas de Search Console del periodo, con sus métricas y si la web las sigue</caption>
        <thead>
          <tr className="border-b border-linea text-tenue">
            <th scope="col" className="py-2 pr-3 font-medium">Consulta</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Clics</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Impresiones</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Posición</th>
            <th scope="col" className="py-2 pl-3 font-medium"><span className="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => {
            const consulta = f.datosExternos.value;
            return (
              <tr key={consulta} className="border-b border-linea">
                <th scope="row" className="max-w-[24rem] py-2 pr-3 font-normal">
                  {f.seguida && f.keywordSeguidaId ? (
                    <Link
                      className="break-all underline decoration-dotted underline-offset-4 hover:no-underline"
                      params={{ webId: siteId }}
                      to="/webs/$webId/seo/palabras-clave"
                      search={{ palabra: (f.keywordSeguidaId ? slugs.get(f.keywordSeguidaId) : undefined) ?? slugDePalabra(consulta) }}
                      aria-label={`Ver la evolución de ${consulta} en palabras clave`}
                    >
                      {consulta}
                    </Link>
                  ) : (
                    <span className="break-all">{consulta}</span>
                  )}
                  {f.seguida ? <span className="ml-2 whitespace-nowrap rounded-full border border-linea bg-hover px-2 py-0.5 text-xs">En seguimiento</span> : null}
                </th>
                <td className="px-3 py-2 text-right tabular-nums">{formatearEntero(f.clics)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatearEntero(f.impresiones)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{f.posicion === null ? "Sin posición" : formatearDecimal(f.posicion)}</td>
                <td className="py-2 pl-3 text-right">
                  {f.seguida ? null : (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={deshabilitado || isPending}
                      aria-label={`Seguir la consulta ${consulta}`}
                      onClick={() => mutate(consulta)}
                    >
                      Seguir
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Lista completa de consultas con filtro, orden y página en la URL, y la acción de seguirla. */
export function ConsultasSeo({ siteId, datos, busqueda, onBuscar }: { siteId: string; datos: ConsultasSeoUi; busqueda: BusquedaConsultasSeo; onBuscar: (cambio: Partial<BusquedaConsultasSeo>) => void }) {
  const puedeSeguir = datos.puedeGestionar && datos.moduloActivo;
  const slugs = slugsDePalabras(datos.palabras);
  const paginas = Math.max(1, Math.ceil(datos.total / datos.porPagina));
  const orden = busqueda.orden ?? "clics";
  return (
    <section aria-labelledby="titulo-consultas" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="titulo-consultas" className="text-base font-semibold">Consultas</h3>
        <div className="flex flex-wrap items-center gap-2">
          <form
            role="search"
            className="flex items-center gap-2"
            aria-label="Filtrar consultas"
            onSubmit={(e) => {
              e.preventDefault();
              const datosForm = new FormData(e.currentTarget);
              onBuscar({ filtro: String(datosForm.get("filtro") ?? "").trim() || undefined, pagina: 1 });
            }}
          >
            <label htmlFor="filtro-consultas" className="sr-only">Filtrar consultas por texto</label>
            <input
              id="filtro-consultas"
              name="filtro"
              type="search"
              defaultValue={busqueda.filtro ?? ""}
              key={busqueda.filtro ?? ""}
              maxLength={100}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              placeholder="Filtrar por texto"
              className="min-h-11 rounded-md border border-campo bg-panel px-3.5 py-2.5 text-texto placeholder:text-tenue"
            />
            <Button type="submit" variant="secondary" size="sm">Filtrar</Button>
          </form>
          <div className="w-48">
            <Select
              aria-label="Ordenar las consultas"
              value={orden}
              onValueChange={(valor) => onBuscar({ orden: valor as BusquedaConsultasSeo["orden"], pagina: 1 })}
              options={CONSULTAS_ORDENES.map((v) => ({ value: v, label: ETIQUETAS_ORDEN[v] }))}
            />
          </div>
        </div>
      </div>
      <p className="text-tenue">
        Solo aparecen las consultas que entraron en las 50 mejores de cada día; las que nunca entraron no se ven y no se pueden seguir.
        {datos.total > 0 ? <> {formatearEntero(datos.total)} consultas en el periodo.</> : null}
      </p>
      {datos.filas.length === 0 ? (
        <EstadoVacio titulo="Sin consultas">
          {(busqueda.filtro ?? "") !== "" ? "Ninguna consulta coincide con el filtro." : "Todavía no hay consultas en este periodo."}
        </EstadoVacio>
      ) : (
        <TablaConsultas siteId={siteId} filas={datos.filas} slugs={slugs} deshabilitado={!puedeSeguir} />
      )}
      {paginas > 1 ? (
        <nav aria-label="Páginas de consultas" className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={datos.pagina <= 1}
            aria-label="Página anterior"
            onClick={() => onBuscar({ pagina: datos.pagina - 1 })}
          >
            <ChevronLeft className="size-4" aria-hidden="true" /> Anterior
          </Button>
          <span className="text-tenue">Página {datos.pagina} de {paginas}</span>
          <Button
            variant="secondary"
            size="sm"
            disabled={datos.pagina >= paginas}
            aria-label="Página siguiente"
            onClick={() => onBuscar({ pagina: datos.pagina + 1 })}
          >
            Siguiente <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </nav>
      ) : null}
    </section>
  );
}

/** Carga, error y pintado de la lista de consultas dentro de la pantalla de Search Console. */
export function ConsultasSeccion({ siteId, consulta, busqueda, onBuscar }: { siteId: string; consulta: UseQueryResult<ConsultasSeoUi>; busqueda: BusquedaConsultasSeo; onBuscar: (cambio: Partial<BusquedaConsultasSeo>) => void }) {
  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando las consultas de Search Console</span>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se han podido cargar las consultas" />;
  return <ConsultasSeo siteId={siteId} datos={consulta.data} busqueda={busqueda} onBuscar={onBuscar} />;
}