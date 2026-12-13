import { useCoste } from "@/lib/use-coste";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { toast } from "sonner";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { InlineNotice } from "@/components/inline-notice";
import { unwrap } from "@/lib/app-error";
import { Button } from "@/components/ui/button";
import { investigarPalabrasClave, promoverPalabraInvestigada, type InvestigacionSeoUi } from "@/server/ui/seo-functions";
import type { BusquedaInvestigacion } from "@/shared/seo-ui";
import { EstadoVacio } from "./dato";
import { ConsumoEnlace } from "./frescura";
import { formatearDecimal, formatearEntero } from "./formato";

const ETIQUETAS_FUENTE: Record<string, string> = {
  "labs.keyword_suggestions": "Sugerencias",
  "labs.related_keywords": "Relacionadas",
  "keywords_data.search_volume": "Volumen",
};

const formatearInstante = (iso: string): string =>
  new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** La competencia llega 0–1; se muestra como porcentaje y lo nulo como «sin dato». */
const formatearCompetencia = (n: number | null): string => (n === null ? "Sin dato" : `${Math.round(n * 100)} %`);

/** Lanza una investigación; al terminar selecciona el resultado nuevo en la URL. */
function useInvestigar(siteId: string, alTerminar: (runId: string) => void) {
  const cliente = useQueryClient();
  const coste = useCoste();
  return useMutation({
    mutationFn: async (semilla: string) => unwrap(await investigarPalabrasClave({ data: { siteId, semilla } })),
    onSuccess: (r) => {
      toast.success(`Investigación lista: ${formatearEntero(r.filas)} palabras${r.costeUsd > 0 ? ` · coste ${coste(r.costeUsd).texto}` : ""}.`);
      alTerminar(r.runId);
      void cliente.invalidateQueries({ queryKey: ["seo", siteId] });
    },
    // La sesión caducada la atiende el punto único; el resto llega como aviso.
    onError: (e) => void aErrorDeFormulario(e, "No se ha podido investigar la palabra semilla. Inténtalo de nuevo."),
  });
}

/** Pasa una palabra investigada al seguimiento; el aviso dice qué pasó con esa fila. */
function usePromover(siteId: string) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: async (filaId: string) => unwrap(await promoverPalabraInvestigada({ data: { siteId, filaId } })),
    onSuccess: async (r) => {
      const linea = r.linea;
      const defecto = "No hemos podido seguir la palabra. Inténtalo de nuevo.";
      if (linea.status === "añadida") toast.success(`«${linea.text}» añadida al seguimiento.`);
      else if (linea.status === "reactivada") toast.success(`«${linea.text}» estaba desactivada y vuelve al seguimiento.`);
      else if (linea.status === "duplicada") toast.info(linea.message ?? "Esa palabra ya estaba en el seguimiento.");
      else toast.warning(linea.message ?? defecto);
      await cliente.invalidateQueries({ queryKey: ["seo", siteId] });
    },
    onError: (e) => void aErrorDeFormulario(e, "No hemos podido seguir la palabra. Inténtalo de nuevo."),
  });
}

type FilaInvestigada = InvestigacionSeoUi["filas"][number];

function TablaInvestigacion({ siteId, filas, deshabilitado }: { siteId: string; filas: FilaInvestigada[]; deshabilitado: boolean }) {
  const { mutate, isPending } = usePromover(siteId);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <caption className="sr-only">Palabras de la investigación, con su volumen, competencia y CPC, y la acción de seguirlas</caption>
        <thead>
          <tr className="border-b border-linea text-tenue">
            <th scope="col" className="py-2 pr-3 font-medium">Palabra</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Volumen</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Competencia</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">CPC</th>
            <th scope="col" className="px-3 py-2 font-medium">Fuente</th>
            <th scope="col" className="py-2 pl-3 font-medium"><span className="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id} className="border-b border-linea">
              <th scope="row" className="max-w-[24rem] py-2 pr-3 font-normal">
                <span className="break-all">{f.keyword}</span>
                {f.promovida ? <span className="ml-2 whitespace-nowrap rounded-full border border-linea bg-hover px-2 py-0.5 text-xs">En seguimiento</span> : null}
              </th>
              <td className="px-3 py-2 text-right tabular-nums">{f.volume === null ? "Sin dato" : formatearEntero(f.volume)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatearCompetencia(f.competition)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{f.cpc === null ? "Sin dato" : formatearDecimal(f.cpc)}</td>
              <td className="px-3 py-2 text-tenue">{ETIQUETAS_FUENTE[f.source] ?? f.source}</td>
              <td className="py-2 pl-3 text-right">
                {f.promovida ? null : (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={deshabilitado || isPending}
                    aria-label={`Seguir la palabra ${f.keyword}`}
                    onClick={() => mutate(f.id)}
                  >
                    Seguir
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Histórico de investigaciones con paginación y apertura de cada una. */
function HistorialInvestigaciones({ datos, onBuscar }: { datos: InvestigacionSeoUi; onBuscar: (cambio: Partial<BusquedaInvestigacion>) => void }) {
  const paginas = Math.max(1, Math.ceil(datos.totalRuns / datos.porPagina));
  return (
    <section aria-labelledby="titulo-historial-investigaciones" className="flex flex-col gap-3">
      <h3 id="titulo-historial-investigaciones" className="text-base font-semibold">Investigaciones anteriores</h3>
      {datos.runs.length === 0 ? (
        <EstadoVacio titulo="Sin investigaciones">Todavía no se ha investigado ninguna palabra semilla en esta web.</EstadoVacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <caption className="sr-only">Investigaciones guardadas, más reciente primero</caption>
            <thead>
              <tr className="border-b border-linea text-tenue">
                <th scope="col" className="py-2 pr-3 font-medium">Fecha</th>
                <th scope="col" className="px-3 py-2 font-medium">Semilla</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Palabras</th>
                <th scope="col" className="py-2 pl-3 font-medium"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {datos.runs.map((r) => (
                <tr key={r.runId} className="border-b border-linea" aria-current={datos.run === r.runId ? "true" : undefined}>
                  <th scope="row" className="py-2 pr-3 font-normal whitespace-nowrap">{formatearInstante(r.researchedAt)}</th>
                  <td className="px-3 py-2">{r.seed}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatearEntero(r.filas)}</td>
                  <td className="py-2 pl-3 text-right">
                    <Button
                      variant={datos.run === r.runId ? "secondary" : "ghost"}
                      size="sm"
                      aria-label={datos.run === r.runId ? `Abierta: investigación «${r.seed}» del ${formatearInstante(r.researchedAt)}` : `Abrir la investigación «${r.seed}» del ${formatearInstante(r.researchedAt)}`}
                      onClick={() => onBuscar({ run: r.runId, pagina: datos.pagina })}
                    >
                      {datos.run === r.runId ? "Abierta" : "Abrir"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {paginas > 1 ? (
        <nav aria-label="Páginas de investigaciones" className="flex items-center gap-2">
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

/** Pantalla de investigación: formulario de semilla, resultado de la investigación abierta e histórico. */
export function InvestigacionSeo({ siteId, datos, onBuscar }: { siteId: string; datos: InvestigacionSeoUi; onBuscar: (cambio: Partial<BusquedaInvestigacion>) => void }) {
  const puedeGestionar = datos.puedeGestionar && datos.moduloActivo;
  const puedeInvestigar = puedeGestionar && !datos.funcionApagada;
  const { mutate, isPending } = useInvestigar(siteId, (runId) => onBuscar({ run: runId, pagina: 1 }));
  const runAbierta = datos.run !== null ? datos.filas : [];
  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="titulo-investigacion" className="flex flex-col gap-3">
        <h2 id="titulo-investigacion" className="text-base font-semibold">Investigación de palabras clave</h2>
        <p className="text-tenue">
          Escribe una palabra semilla y Datos SEO avanzados devuelve sugerencias y palabras relacionadas con su volumen de búsqueda, competencia y CPC.
          Cada investigación se guarda en el histórico de esta web; gastar consume del presupuesto mensual de SEO.
        </p>
        {datos.funcionApagada ? (
          <InlineNotice nivel="aviso" title="La investigación de palabras clave está apagada en esta web">
            <p>
              No se hará ninguna petición ni se gastará nada mientras esté apagada. Enciéndela en <ConsumoEnlace />.
            </p>
          </InlineNotice>
        ) : null}
        {datos.cuentaDataforseo ? null : (
          <InlineNotice nivel="aviso" title="Falta la cuenta de Datos SEO avanzados">
            <p>
              Conecta la cuenta en{" "}
              <Link to="/integraciones/datos-seo" className="underline underline-offset-4 hover:text-texto">Integraciones</Link>{" "}
              antes de investigar: sin ella no se hace ninguna petición.
            </p>
          </InlineNotice>
        )}
        <form
          className="flex flex-wrap items-end gap-2"
          aria-label="Investigar una palabra semilla"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const semilla = String(form.get("semilla") ?? "").trim();
            if (semilla === "") {
              toast.warning("Escribe la palabra semilla a investigar.");
              return;
            }
            mutate(semilla);
          }}
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="semilla-investigacion" className="text-sm font-medium">Palabra semilla</label>
            <input
              id="semilla-investigacion"
              name="semilla"
              type="text"
              maxLength={200}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              disabled={!puedeInvestigar || !datos.cuentaDataforseo}
              placeholder="p. ej. fontanero zaragoza"
              className="min-h-11 rounded-md border border-campo bg-panel px-3.5 py-2.5 text-texto placeholder:text-tenue disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>
          <Button type="submit" disabled={!puedeInvestigar || !datos.cuentaDataforseo || isPending}>
            <Search className="size-4" aria-hidden="true" />
            {isPending ? "Investigando…" : "Investigar"}
          </Button>
        </form>
      </section>
      {datos.run !== null ? (
        <section aria-labelledby="titulo-resultado-investigacion" className="flex flex-col gap-3">
          <h3 id="titulo-resultado-investigacion" className="text-base font-semibold">Resultado de la investigación</h3>
          {runAbierta.length === 0 ? (
            <EstadoVacio titulo="Investigación vacía">
              Esa investigación no tiene filas guardadas; puede que se podaran del histórico o que no diera resultados.
            </EstadoVacio>
          ) : (
            <>
              <p className="text-tenue">
                {formatearEntero(runAbierta.length)} palabras. El volumen y el CPC van en dólares; la competencia es la de Google Ads, de 0 a 1.
              </p>
              <TablaInvestigacion siteId={siteId} filas={runAbierta} deshabilitado={!puedeGestionar} />
            </>
          )}
        </section>
      ) : null}
      <HistorialInvestigaciones datos={datos} onBuscar={onBuscar} />
    </div>
  );
}

/** Pantalla de investigación: formulario de semilla, resultado de la investigación abierta e histórico. */