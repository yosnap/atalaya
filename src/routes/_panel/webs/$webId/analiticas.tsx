import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Plug } from "lucide-react";
import { Desgloses } from "@/components/analiticas/desgloses";
import { FiltrosAnaliticas } from "@/components/analiticas/filtros";
import { diaLargo, hoyEnZona, marcarIncompletos, type SerieLinea } from "@/components/chart-line-data";
import { ChartLine } from "@/components/chart-line";
import { Dato, Tarjeta } from "@/components/panel/tarjeta";
import { colorSerie } from "@/components/escrutinio/barra-escrutado";
import { ErrorPanel } from "@/components/error-panel";
import { FreshnessBadge } from "@/components/freshness-badge";
import { InlineNotice } from "@/components/inline-notice";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { avisosDeAnaliticas } from "@/lib/analiticas-avisos";
import { analiticasQuery } from "@/lib/queries";
import { busquedaAnaliticasSchema, COMPARAR_POR_DEFECTO, FUENTE_POR_DEFECTO, PERIODO_POR_DEFECTO, type SerieMetricaUi } from "@/shared/analiticas";
import { ETIQUETA_FUENTE } from "@/shared/ui-contract";

export const Route = createFileRoute("/_panel/webs/$webId/analiticas")({
  validateSearch: (entrada: Record<string, unknown>) => busquedaAnaliticasSchema.parse(entrada),
  head: () => ({ meta: [{ title: "Analíticas de la web · Atalaya" }] }),
  component: Analiticas,
});

const numero = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });

/** Suma de un periodo: los días incompletos o sin dato no cuentan. */
function totalDe(puntos: { valor: number | null }[]): number {
  return puntos.reduce((suma, p) => suma + (p.valor ?? 0), 0);
}

/** Variación porcentual frente al periodo anterior, redondeada a un decimal. */
function variacion(actual: number, anterior: number | null): number | null {
  if (anterior === null || anterior === 0) return null;
  return Math.round(((actual - anterior) / anterior) * 1000) / 10;
}

function aSeries(s: SerieMetricaUi, baseDia: string): SerieLinea[] {
  const hoy = hoyEnZona(baseDia);
  const actual: SerieLinea = { id: s.metric, nombre: s.nombre, baseDia, puntos: marcarIncompletos(s.actual, hoy) };
  return s.anterior ? [actual, { id: `${s.metric}-anterior`, nombre: "Periodo anterior", baseDia, puntos: s.anterior }] : [actual];
}

function Analiticas() {
  const { webId } = Route.useParams();
  const busqueda = Route.useSearch();
  const periodo = busqueda.periodo ?? PERIODO_POR_DEFECTO;
  const fuente = busqueda.fuente ?? FUENTE_POR_DEFECTO;
  const comparar = busqueda.comparar ?? COMPARAR_POR_DEFECTO;
  const navigate = useNavigate({ from: Route.fullPath });
  const consulta = useQuery(analiticasQuery(webId, periodo, fuente, comparar));

  const filtros = (
    <FiltrosAnaliticas
      periodo={periodo}
      fuente={fuente}
      comparar={comparar}
      onCambio={(cambio) => void navigate({ search: (previa) => ({ ...previa, ...cambio }) })}
    />
  );

  if (consulta.isPending) {
    return (
      <div className="flex flex-col gap-4">
        {filtros}
        <div role="status">
          <span className="sr-only">Cargando las analíticas</span>
          <Skeleton className="h-60 w-full" />
        </div>
      </div>
    );
  }
  if (consulta.isError) {
    return (
      <div className="flex flex-col gap-4">
        {filtros}
        <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se han podido cargar las analíticas" />
      </div>
    );
  }

  const d = consulta.data;
  const c = d.conexion;
  const avisos = avisosDeAnaliticas(d);
  const nombreFuente = ETIQUETA_FUENTE[c?.source ?? ""] ?? ETIQUETA_FUENTE[fuente.replace("-", "_")] ?? fuente;
  const baseDia = c?.baseDia ?? "UTC";
  const hayCifras = d.series.length > 0;

  return (
    <div className="flex flex-col gap-4">
      {filtros}

      <header>
        <h2 className="text-base font-semibold">{nombreFuente}</h2>
        <p className="text-tenue">
          Del <span className="font-mono">{diaLargo(d.desde)}</span> al <span className="font-mono">{diaLargo(d.hasta)}</span>, fechas en <span className="font-mono">Europe/Madrid</span>.
          {c ? <> Esta fuente cuenta el día según <span className="font-mono">{baseDia}</span>.</> : null}
        </p>
        {c ? <FreshnessBadge className="mt-2" estado={c.estado} ultimoDia={c.ultimoDia} ultimaLecturaOk={c.ultimaLecturaOk} /> : null}
      </header>

      {avisos.length > 0 ? (
        <div className="flex flex-col gap-3">
          {avisos.map((a) => (
            <InlineNotice key={a.id} nivel={a.nivel} title={a.titulo}>
              <p>{a.texto}</p>
              {a.conEnlace ? (
                <Link to="/webs/$webId/conexiones" params={{ webId }} search={{ google: undefined }} className={buttonVariants({ variant: "secondary", size: "sm", className: "mt-3" })}>
                  <Plug aria-hidden="true" />
                  Ir a Conexiones
                </Link>
              ) : null}
            </InlineNotice>
          ))}
        </div>
      ) : null}

      {hayCifras ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {d.series.map((s) => {
              const total = totalDe(s.actual);
              const antes = s.anterior ? totalDe(s.anterior) : null;
              const cambio = variacion(total, antes);
              return (
                <section key={s.metric} className="tarjeta" aria-label={s.nombre}>
                  <Dato
                    rotulo={s.nombre}
                    cifra={`${numero.format(total)}${s.unidad ? ` ${s.unidad}` : ""}`}
                    detalle={
                      cambio === null
                        ? "Sin periodo anterior con el que comparar"
                        : `${cambio >= 0 ? "+" : ""}${numero.format(cambio)} % frente al periodo anterior`
                    }
                    tono={cambio === null ? "normal" : cambio >= 0 ? "positivo" : "error"}
                  />
                </section>
              );
            })}
          </div>
          {d.comparando ? <p className="text-sm text-tenue">El periodo anterior se dibuja sobre los mismos días relativos del actual.</p> : null}
          <section aria-label="Gráficas" className="grid gap-3 lg:grid-cols-2">
            {d.series.map((s) => (
              <ChartLine key={s.metric} titulo={s.nombre} series={aSeries(s, baseDia)} anotaciones={d.anotaciones} unidad={s.unidad} altura={200} color={colorSerie(c?.source ?? "")} />
            ))}
          </section>
          <Tarjeta titulo="Desgloses del periodo" detalle="De dónde viene cada cifra dentro del periodo.">
            <Desgloses desgloses={d.desgloses} />
          </Tarjeta>
        </>
      ) : avisos.length === 0 ? (
        <p className="text-tenue">No hay datos de esta fuente en el periodo elegido.</p>
      ) : null}
    </div>
  );
}
