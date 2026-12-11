import type { UseQueryResult } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ErrorPanel } from "@/components/error-panel";
import { InlineNotice } from "@/components/inline-notice";
import { Skeleton } from "@/components/ui/skeleton";
import { GSC_CAMBIO_ETIQUETA, GSC_CAMBIOS, type CambiosBusquedasUi, type GscCambio } from "@/shared/search-console-ui";
import { EstadoVacio } from "./dato";
import { formatearDecimal, formatearDia, formatearEntero } from "./formato";

const AYUDA: Record<GscCambio, string> = {
  nuevas: "No tenían impresiones en el periodo anterior.",
  "entraron-top10": "Estaban por detrás del puesto 10 y ahora están dentro.",
  "salieron-top10": "Estaban en el top 10 y ahora están por detrás.",
  mejoradas: "Han subido al menos 3 puestos.",
  empeoradas: "Han bajado al menos 3 puestos.",
  "cerca-top10": "Posición media entre 10,1 y 20: un empujón las metería en el top 10.",
};

const pos = (p: number | null) => (p === null ? "—" : formatearDecimal(p));

/** Seis contadores de cambios (28 días frente a los 28 anteriores); cada uno enlaza a su lista en Consultas. */
export function CambiosBusquedas({ siteId, consulta }: { siteId: string; consulta: UseQueryResult<CambiosBusquedasUi> }) {
  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando los cambios en búsquedas</span>
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se han podido cargar los cambios en búsquedas" />;
  const d = consulta.data;
  // Sin datos fiables no se pintan contadores: un cero aquí sería un dato inventado.
  if (d.estado !== "ok" || !d.cambios) {
    return (
      <section aria-labelledby="titulo-cambios" className="flex flex-col gap-2">
        <h3 id="titulo-cambios" className="text-base font-semibold">Cambios en búsquedas</h3>
        <InlineNotice nivel={d.estado === "error" ? "error" : "info"}>{d.mensaje ?? "Todavía no hay datos para comparar."}</InlineNotice>
      </section>
    );
  }
  const c = d.cambios;
  return (
    <section aria-labelledby="titulo-cambios" className="flex flex-col gap-3">
      <div>
        <h3 id="titulo-cambios" className="text-base font-semibold">Cambios en búsquedas</h3>
        <p className="text-tenue">
          Del {formatearDia(c.periodo.from)} al {formatearDia(c.periodo.to)} frente al {formatearDia(c.anterior.from)} – {formatearDia(c.anterior.to)}. Solo consultas con al menos {formatearEntero(c.minimoImpresiones)} impresiones.
        </p>
      </div>
      {c.nuevasNoFiables ? <InlineNotice nivel="aviso">El periodo anterior se leyó incompleto (Google devolvió el máximo de filas), así que no se marcan consultas como nuevas: no se podría distinguir una consulta nueva de una que se quedó fuera de la lectura.</InlineNotice> : null}
      {c.truncado ? <InlineNotice nivel="aviso">Google ha devuelto el máximo de filas: las consultas con menos clics no se han podido clasificar y los contadores pueden quedarse cortos.</InlineNotice> : null}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {GSC_CAMBIOS.map((cambio) => {
          const g = c.grupos[cambio];
          return (
            <li key={cambio} className="tarjeta p-4">
              <Link
                to="/webs/$webId/seo/search-console"
                params={{ webId: siteId }}
                search={{ pestana: "consultas", cambio }}
                className="flex min-h-11 flex-col gap-1 rounded-md"
              >
                <span className="dato-rotulo">{GSC_CAMBIO_ETIQUETA[cambio]}</span>
                <span className="dato-cifra">{formatearEntero(g.total)}</span>
                <span className="text-xs text-tenue">{AYUDA[cambio]}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Lista de un cambio concreto con la posición actual y la anterior; sustituye a la tabla mientras `?cambio=` esté en la URL. */
export function ListaCambio({ cambio, consulta, quitar }: { cambio: GscCambio; consulta: UseQueryResult<CambiosBusquedasUi>; quitar: React.ReactNode }) {
  const grupo = consulta.data?.cambios?.grupos[cambio];
  return (
    <section aria-labelledby="titulo-lista-cambio" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="titulo-lista-cambio" className="text-base font-semibold">{GSC_CAMBIO_ETIQUETA[cambio]}</h3>
        {quitar}
      </div>
      {!grupo ? (
        <EstadoVacio titulo="Sin datos de cambios">{consulta.isPending ? "Cargando…" : (consulta.data?.mensaje ?? "Todavía no hay datos para comparar.")}</EstadoVacio>
      ) : grupo.filas.length === 0 ? (
        <EstadoVacio titulo="Sin consultas">Ninguna consulta cumple este cambio en el periodo.</EstadoVacio>
      ) : (
        <div className="tarjeta overflow-x-auto">
          <table className="tabla-densa w-full text-left">
            <caption className="sr-only">Consultas con el cambio «{GSC_CAMBIO_ETIQUETA[cambio]}»</caption>
            <thead>
              <tr>
                <th scope="col">Consulta</th>
                <th scope="col" className="text-right">Posición actual</th>
                <th scope="col" className="text-right">Posición anterior</th>
                <th scope="col" className="text-right">Impresiones</th>
              </tr>
            </thead>
            <tbody>
              {grupo.filas.map((f) => (
                <tr key={f.consulta}>
                  <th scope="row" className="font-normal"><span className="break-all">{f.consulta}</span></th>
                  <td className="text-right tabular-nums">{pos(f.posicionActual)}</td>
                  <td className="text-right tabular-nums">{pos(f.posicionAnterior)}</td>
                  <td className="text-right tabular-nums">{formatearEntero(f.impresiones)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {grupo && grupo.total > grupo.filas.length ? <p className="text-sm text-tenue">Se muestran las {formatearEntero(grupo.filas.length)} con más impresiones de {formatearEntero(grupo.total)}.</p> : null}
    </section>
  );
}
