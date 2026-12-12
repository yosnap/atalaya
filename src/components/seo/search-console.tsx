import type { UseQueryResult } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { InlineNotice } from "@/components/inline-notice";
import type { SearchConsoleSeoUi } from "@/server/ui/seo-functions";
import {
  GSC_RANGO_DEFECTO,
  type BusquedaSearchConsole,
  type CambiosBusquedasUi,
  type InformeSearchConsoleUi,
} from "@/shared/search-console-ui";
import { CambiosBusquedas, ListaCambio } from "./cambios-busquedas";
import { EstadoVacio } from "./dato";
import { formatearDecimal, formatearEntero } from "./formato";
import { CabeceraSearchConsole } from "./search-console-cabecera";
import { GraficaSearchConsole } from "./search-console-grafica";
import { TablaSearchConsole } from "./search-console-tabla";

/** Sitemaps e inspecciones de URL (lo que lee el trabajador cada día). */
function Indexacion({ base }: { base: SearchConsoleSeoUi }) {
  const i = base.indexacion;
  return (
    <section aria-labelledby="titulo-indexacion" className="flex flex-col gap-3">
      <h3 id="titulo-indexacion" className="text-base font-semibold">Indexación</h3>
      {i && i.sitemaps.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {i.sitemaps.map((s) => (
            <li key={s.datosExternos.path}>
              <span className="break-all">{s.datosExternos.path}</span>
              <span className="text-tenue"> · enviadas {formatearEntero(s.metrics.urls_enviadas ?? 0)} · indexadas {formatearEntero(s.metrics.urls_indexadas ?? 0)} · errores {formatearEntero(s.metrics.errores ?? 0)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-tenue">Sin sitemaps leídos todavía.</p>
      )}
      {i && i.inspections.length > 0 ? (
        <p className="text-tenue">URL inspeccionadas: {formatearEntero(i.inspections.filter((x) => x.indexed).length)} indexadas de {formatearEntero(i.inspections.length)} ({formatearDecimal((i.inspections.filter((x) => x.indexed).length / i.inspections.length) * 100)} %).</p>
      ) : null}
    </section>
  );
}

interface Propiedades {
  siteId: string;
  informe: InformeSearchConsoleUi;
  base: SearchConsoleSeoUi | undefined;
  cambios: UseQueryResult<CambiosBusquedasUi>;
  busqueda: BusquedaSearchConsole;
  onBuscar: (cambio: Partial<BusquedaSearchConsole>) => void;
}

/** Search Console al estilo de un cuadro de mando: rango y filtros, KPI y gráfica, cambios en búsquedas, tabla por dimensión e indexación. */
export function SearchConsoleSeo({ siteId, informe, base, cambios, busqueda, onBuscar }: Propiedades) {
  const rango = busqueda.rango ?? GSC_RANGO_DEFECTO;
  const pestana = busqueda.pestana ?? "consultas";
  const orden = busqueda.orden ?? "clics";
  const cuerpo =
    informe.estado === "sin-conexion" ? (
      <EstadoVacio titulo="Search Console no está conectada">{informe.mensaje} Conéctala en la ficha de la web para leer clics, impresiones y posiciones.</EstadoVacio>
    ) : informe.estado === "modulo-apagado" ? (
      <EstadoVacio titulo="Sin datos de Search Console">Con el módulo apagado no se lee nada.</EstadoVacio>
    ) : informe.estado === "error" ? (
      <InlineNotice nivel="error" title="No se ha podido leer Search Console">{informe.mensaje}</InlineNotice>
    ) : (
      <>
        {informe.truncadoSerie ? <InlineNotice nivel="aviso">Google ha devuelto el máximo de filas al leer la serie diaria: los totales y la gráfica pueden quedarse cortos en los días con más datos.</InlineNotice> : null}
        <GraficaSearchConsole datos={informe} series={busqueda.series} onSeries={(series) => onBuscar({ series })} />
        <CambiosBusquedas siteId={siteId} consulta={cambios} />
        {busqueda.cambio ? (
          <ListaCambio
            cambio={busqueda.cambio}
            consulta={cambios}
            quitar={
              <Link to="/webs/$webId/seo/search-console" params={{ webId: siteId }} search={{ ...busqueda, cambio: undefined, pagina: undefined }} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">
                Quitar el filtro de cambio
              </Link>
            }
          />
        ) : (
          <TablaSearchConsole siteId={siteId} datos={informe} busqueda={busqueda} pestana={pestana} orden={orden} rango={rango} onBuscar={onBuscar} />
        )}
      </>
    );
  return (
    <div className="flex flex-col gap-6">
      {base ? <CabeceraSearchConsole siteId={siteId} busqueda={busqueda} rango={rango} granularidad={informe.granularidad} periodo={informe.periodo} base={base} onBuscar={onBuscar} /> : null}
      {cuerpo}
      {base ? <Indexacion base={base} /> : null}
    </div>
  );
}
