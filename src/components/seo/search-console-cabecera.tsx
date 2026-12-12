import { useQueryClient } from "@tanstack/react-query";
import { History } from "lucide-react";
import { Confirmar } from "@/components/alertas/confirmar";
import { Segmentado } from "@/components/ui/segmentado";
import { rellenarSearchConsole, type SearchConsoleSeoUi } from "@/server/ui/seo-functions";
import {
  GSC_GRANULARIDADES,
  GSC_RANGO_ETIQUETA,
  GSC_TIPO_BUSQUEDA_DEFECTO,
  GSC_TIPO_BUSQUEDA_ETIQUETA,
  GSC_TIPOS_BUSQUEDA,
  GSC_RANGOS,
  parsearFiltros,
  serializarFiltros,
  type BusquedaSearchConsole,
  type GscFiltro,
  type GscGranularidad,
  type GscRango,
  type PeriodoGsc,
} from "@/shared/search-console-ui";
import { Frescura } from "./frescura";
import { formatearDia } from "./formato";
import { FiltrosSearchConsole } from "./search-console-filtros";
import { useEscrituraSeo } from "./use-escritura-seo";

const GRANULARIDAD_ETIQUETA: Record<GscGranularidad, string> = { diaria: "Diaria", semanal: "Semanal" };

interface Propiedades {
  siteId: string;
  busqueda: BusquedaSearchConsole;
  rango: GscRango;
  granularidad: GscGranularidad;
  periodo: PeriodoGsc | null;
  base: SearchConsoleSeoUi;
  onBuscar: (cambio: Partial<BusquedaSearchConsole>) => void;
}

/** Rango, granularidad, filtros, frescura y lectura histórica: todo lo que gobierna el informe. */
export function CabeceraSearchConsole({ siteId, busqueda, rango, granularidad, periodo, base, onBuscar }: Propiedades) {
  const cliente = useQueryClient();
  const { mutacion } = useEscrituraSeo<void, { rangos: number }>(
    siteId,
    () => rellenarSearchConsole({ data: { siteId } }),
    (r) => (r.rangos > 0 ? `Lectura de 16 meses encolada (${r.rangos} tramos). Los datos irán apareciendo.` : "No hay una conexión activa de Search Console: no se ha encolado nada."),
    "No hemos podido pedir la lectura histórica. Inténtalo de nuevo.",
    () => void cliente.invalidateQueries({ queryKey: ["seo", siteId] }),
  );
  const filtros = parsearFiltros(busqueda.filtro);
  const cambiarFiltros = (nuevos: GscFiltro[]) => onBuscar({ filtro: nuevos.length > 0 ? serializarFiltros(nuevos) : undefined, pagina: 1 });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Segmentado etiqueta="Rango de fechas" value={rango} onValueChange={(v) => onBuscar({ rango: v, pagina: 1 })} opciones={GSC_RANGOS.map((r) => ({ value: r, etiqueta: GSC_RANGO_ETIQUETA[r] }))} />
        <Segmentado etiqueta="Granularidad de la gráfica" value={granularidad} onValueChange={(v) => onBuscar({ granularidad: v })} opciones={GSC_GRANULARIDADES.map((g) => ({ value: g, etiqueta: GRANULARIDAD_ETIQUETA[g] }))} />
        <Frescura fuente="Search Console" estado={base.consola?.freshness ?? null} />
        {base.puedeGestionar && base.puedeRellenar ? (
          <Confirmar etiqueta="Leer 16 meses" icono={<History className="size-4" aria-hidden="true" />} titulo="Leer el histórico de Search Console" descripcion="Se pedirán a Google los últimos 16 meses en tramos pequeños. No cuesta nada, pero puede tardar un rato en completarse." accion="Pedir lectura" pendiente={mutacion.isPending} onConfirmar={() => mutacion.mutate()} />
        ) : null}
      </div>
      {periodo ? (
        <p className="text-tenue">
          Del {formatearDia(periodo.from)} al {formatearDia(periodo.to)} (días de Google, hora del Pacífico).
          {periodo.recortado ? " El inicio pedido quedaba fuera de lo que Search Console conserva y se ha recortado." : ""}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <FiltrosSearchConsole filtros={filtros} alCambiar={cambiarFiltros} />
        <Segmentado
          etiqueta="Tipo de búsqueda"
          value={busqueda["tipo-busqueda"] ?? GSC_TIPO_BUSQUEDA_DEFECTO}
          onValueChange={(v) => onBuscar({ "tipo-busqueda": v === GSC_TIPO_BUSQUEDA_DEFECTO ? undefined : v, pagina: 1, "consulta-paginas": undefined })}
          opciones={GSC_TIPOS_BUSQUEDA.map((t) => ({ value: t, etiqueta: GSC_TIPO_BUSQUEDA_ETIQUETA[t] }))}
        />
      </div>
    </div>
  );
}
