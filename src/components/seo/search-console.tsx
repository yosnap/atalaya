import { Frescura } from "./frescura";
import { useQueryClient } from "@tanstack/react-query";
import { History } from "lucide-react";
import { ChartLine } from "@/components/chart-line";
import { Confirmar } from "@/components/alertas/confirmar";
import { InlineNotice } from "@/components/inline-notice";
import { rellenarSearchConsole, type SearchConsoleSeoUi } from "@/server/ui/seo-functions";
import type { BusquedaConsultasSeo } from "@/shared/seo-ui";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ConsultasSeoUi } from "@/server/ui/seo-functions";
import { ConsultasSeccion } from "./consultas";
import { Dato, EstadoVacio } from "./dato";
import { formatearDecimal, formatearDia, formatearEntero } from "./formato";
import { useEscrituraSeo } from "./use-escritura-seo";

type Fila = { clicks: number; impressions: number; datosExternos: { value: string } };

function Tabla({ titulo, filas }: { titulo: string; filas: Fila[] }) {
  if (filas.length === 0) return <EstadoVacio titulo={titulo}>Todavía no hay filas en este periodo.</EstadoVacio>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <caption className="pb-2 text-left font-semibold">{titulo}</caption>
        <thead>
          <tr className="border-b border-linea text-tenue">
            <th scope="col" className="py-2 pr-3 font-medium">Elemento</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Clics</th>
            <th scope="col" className="py-2 pl-3 text-right font-medium">Impresiones</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.datosExternos.value} className="border-b border-linea">
              <th scope="row" className="max-w-[28rem] truncate py-2 pr-3 font-normal" title={f.datosExternos.value}>{f.datosExternos.value}</th>
              <td className="px-3 py-2 text-right tabular-nums">{formatearEntero(f.clicks)}</td>
              <td className="py-2 pl-3 text-right tabular-nums">{formatearEntero(f.impressions)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Search Console de los últimos 90 días, indexación y relleno de 16 meses. La lista de consultas trae filtro, orden y página de la URL. */
export function SearchConsoleSeo({ siteId, datos, consultas, busqueda, onBuscar }: { siteId: string; datos: SearchConsoleSeoUi; consultas: UseQueryResult<ConsultasSeoUi>; busqueda: BusquedaConsultasSeo; onBuscar: (cambio: Partial<BusquedaConsultasSeo>) => void }) {
  const cliente = useQueryClient();
  const { mutacion } = useEscrituraSeo<void, { rangos: number }>(siteId, () => rellenarSearchConsole({ data: { siteId } }), (r) => (r.rangos > 0 ? `Lectura de 16 meses encolada (${r.rangos} tramos). Los datos irán apareciendo.` : "No hay una conexión activa de Search Console: no se ha encolado nada."), "No hemos podido pedir la lectura histórica. Inténtalo de nuevo.", () => void cliente.invalidateQueries({ queryKey: ["seo", siteId] }));
  const c = datos.consola;
  if (!c) return <EstadoVacio titulo="Sin datos de Search Console">Con el módulo apagado no se lee nada.</EstadoVacio>;
  const base = "America/Los_Angeles";
  const serie = (metric: "clicks" | "impressions", nombre: string) => ({ id: metric, nombre, baseDia: base, puntos: c.days.map((d) => ({ dia: d.date, valor: d[metric] })) });
  const i = datos.indexacion;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-tenue">Del {formatearDia(datos.rango.from)} al {formatearDia(datos.rango.to)}</p>
        <Frescura fuente="Search Console" estado={datos.consola?.freshness ?? null} />
        {datos.puedeGestionar && datos.puedeRellenar ? (
          <Confirmar etiqueta="Leer 16 meses" icono={<History className="size-4" aria-hidden="true" />} titulo="Leer el histórico de Search Console" descripcion="Se pedirán a Google los últimos 16 meses en tramos pequeños. No cuesta nada, pero puede tardar un rato en completarse." accion="Pedir lectura" pendiente={mutacion.isPending} onConfirmar={() => mutacion.mutate()} />
        ) : null}
      </div>
      {c.days.length === 0 ? (
        <InlineNotice nivel="info" title="Todavía no hay datos de Search Console">
          {datos.puedeRellenar ? "La lectura diaria los traerá mañana; si quieres el histórico, pídelo con el botón de arriba." : "Conecta Search Console en Conexiones para empezar a leer clics e impresiones."}
        </InlineNotice>
      ) : (
        <>
          <dl className="grid gap-3 sm:grid-cols-2">
            <Dato titulo="Clics">{formatearEntero(c.totals.clicks)}</Dato>
            <Dato titulo="Impresiones">{formatearEntero(c.totals.impressions)}</Dato>
          </dl>
          <ChartLine titulo="Clics por día" series={[serie("clicks", "Clics")]} altura={200} />
          <ChartLine titulo="Impresiones por día" series={[serie("impressions", "Impresiones")]} altura={200} />
          <ConsultasSeccion siteId={siteId} consulta={consultas} busqueda={busqueda} onBuscar={onBuscar} />
          <Tabla titulo="Mejores páginas" filas={c.topPages} />
        </>
      )}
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
    </div>
  );
}
