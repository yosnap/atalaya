import { CircleAlert, CircleCheck, CircleDashed } from "lucide-react";
import { formatearDia } from "@/components/seo/formato";
import type { ReportView } from "@/shared/report-view-schema";
import { formatearValor } from "@/components/chart-line-data";
import { REPORT_SECTION_LABELS } from "@/shared/report-schema";
import type { ReportSectionView } from "@/shared/report-view-schema";

const euros = (v: number | null) => (v === null ? "Sin dato" : new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(v));
const entero = (v: number) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 }).format(v);
const variacion = (valor: number, anterior: number | null): string => {
  if (anterior === null || anterior === 0) return "—";
  const p = ((valor - anterior) / Math.abs(anterior)) * 100;
  return `${p > 0 ? "+" : ""}${new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(p)} %`;
};

const ETIQUETA = "text-[0.75rem] font-medium uppercase tracking-[0.08em] text-tenue";

/** Nombre legible de cada fuente: al cliente no se le enseña el identificador interno. */
const NOMBRE_FUENTE: Record<string, string> = {
  ga4: "Google Analytics 4",
  "search-console": "Search Console",
  search_console: "Search Console",
  cloudflare: "Cloudflare",
  clarity: "Microsoft Clarity",
};

type FrescuraVista = ReportView["secciones"][number]["frescura"];

/**
 * Frescura en una frase, no en una insignia: quien lee un informe no tiene por qué saber qué significa «desfasado».
 * Dice hasta cuándo hay datos y qué implica, y nunca deja leer una cifra vieja como actual.
 */
function Frescura({ frescura }: { frescura: FrescuraVista }) {
  const hasta = (
    <>
      Datos hasta el <span className="font-mono tabular-nums">{frescura.ultimoDia ? formatearDia(frescura.ultimoDia) : "—"}</span>.
    </>
  );
  const icono = "mr-1.5 inline size-3.5 align-[-2px]";
  if (frescura.estado === "al_dia") {
    return (
      <p className="text-xs text-tenue">
        <CircleCheck className={`${icono}`} aria-hidden="true" />
        {hasta} Al día.
      </p>
    );
  }
  if (frescura.estado === "error") {
    return (
      <p className="text-xs text-error">
        <CircleAlert className={icono} aria-hidden="true" />
        La última lectura falló: las cifras son las de la última lectura correcta.
      </p>
    );
  }
  return (
    <p className="text-xs text-tenue">
      <CircleDashed className={icono} aria-hidden="true" />
      {hasta} Los últimos días del periodo todavía no están en la plataforma.
    </p>
  );
}

function Tabla({ titulo, columnas, filas }: { titulo: string; columnas: string[]; filas: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{titulo}</caption>
        <thead>
          <tr className="border-b border-linea-fuerte">
            {columnas.map((c, i) => (
              <th key={c} scope="col" className={`${ETIQUETA} ${i === 0 ? "text-left" : "text-right"} pb-2 pr-3 last:pr-0`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((fila, i) => (
            <tr key={i} className="border-b border-linea last:border-0">
              {fila.map((celda, j) =>
                j === 0 ? (
                  <th key={j} scope="row" className="py-2.5 pr-3 text-left font-normal">
                    {celda}
                  </th>
                ) : (
                  <td key={j} className="py-2.5 pr-3 text-right font-mono text-[0.8125rem] tabular-nums last:pr-0">
                    {celda}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Pares dato/valor: una lista con reglas finas, sin tabla, que se lee mejor y ocupa menos. */
function Datos({ titulo, filas }: { titulo: string; filas: [string, string | number][] }) {
  return (
    <div className="flex flex-col">
      <h3 className={`${ETIQUETA} pb-2`}>{titulo}</h3>
      <dl className="flex flex-col">
        {filas.map(([rotulo, valor]) => (
          <div key={rotulo} className="flex items-baseline justify-between gap-4 border-b border-linea py-2.5 last:border-0">
            <dt>{rotulo}</dt>
            <dd className="font-mono text-[0.8125rem] tabular-nums">{valor}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Contenido({ s }: { s: ReportSectionView }) {
  if (s.seccion === "analiticas") {
    if (s.fuentes.length === 0) return <p className="text-sm text-tenue">No hay datos de analíticas en este periodo.</p>;
    return (
      <div className="flex flex-col gap-6">
        {s.fuentes.map((f) => (
          <div key={f.fuente} className="flex flex-col gap-3">
            <h3 className="text-[0.8125rem] font-semibold">{NOMBRE_FUENTE[f.fuente] ?? f.fuente}</h3>
            <Tabla
              titulo={`Métricas de ${f.fuente}`}
              columnas={["Métrica", "Periodo", "Periodo anterior", "Variación"]}
              filas={f.metricas.map((m) => [m.nombre, formatearValor(m.valor, m.unidad ?? undefined), m.anterior === null ? "Sin dato" : formatearValor(m.anterior, m.unidad ?? undefined), variacion(m.valor, m.anterior)])}
            />
          </div>
        ))}
      </div>
    );
  }
  if (s.seccion === "seo") {
    const p = s.problemasAbiertos;
    const total = p.critica + p.alta + p.media + p.baja;
    return (
      <div className="flex flex-col gap-6">
        <Datos
          titulo="Buscador"
          filas={[
            ["Clics", entero(s.searchConsole.clics)],
            ["Impresiones", entero(s.searchConsole.impresiones)],
            ...(s.palabrasConPosicion === 0
              ? []
              : ([
                  ["Posición media", s.posicionMedia === null ? "Sin dato" : formatearValor(s.posicionMedia)],
                  ["Palabras con posición", entero(s.palabrasConPosicion)],
                ] as [string, string][])),
          ]}
        />
        {s.palabrasConPosicion === 0 ? <p className="text-sm text-tenue">Todavía no se sigue ninguna palabra clave para esta web.</p> : null}
        {total === 0 ? (
          <p className="text-sm text-tenue">Sin problemas técnicos abiertos en la última auditoría.</p>
        ) : (
          <Datos
            titulo="Problemas abiertos"
            filas={[
              ["Crítica", entero(p.critica)],
              ["Alta", entero(p.alta)],
              ["Media", entero(p.media)],
              ["Baja", entero(p.baja)],
            ]}
          />
        )}
      </div>
    );
  }
  if (s.seccion === "campanas") {
    return (
      <div className="flex flex-col gap-6">
        <Datos
          titulo="Inversión y retorno"
          filas={[
            ["Gasto", euros(s.gasto)],
            ["Clics", entero(s.clics)],
            ["Conversiones", entero(s.conversiones)],
            ["Coste por conversión", euros(s.cpa)],
            ["Retorno de la inversión (ROAS)", s.roas === null ? "Sin dato" : formatearValor(s.roas)],
          ]}
        />
        {s.sinConversionAEur ? <p className="text-sm text-tenue">Alguna campaña no tiene conversión a euros: su retorno no se calcula.</p> : null}
        {s.campanas.length > 0 ? (
          <Tabla
            titulo="Campañas con más gasto"
            columnas={["Campaña", "Plataforma", "Gasto", "Conversiones"]}
            filas={s.campanas.map((c) => [c.nombre, c.plataforma, euros(c.gasto), entero(c.conversiones)])}
          />
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <Datos
        titulo="Comprobaciones"
        filas={[
          ["Páginas comprobadas", entero(s.paginasComprobadas)],
          ["Páginas con avisos", entero(s.paginasConAvisos)],
          ["Hallazgos de etiquetas (altos)", entero(s.hallazgosGtm.alto)],
          ["Hallazgos de etiquetas (avisos)", entero(s.hallazgosGtm.aviso)],
        ]}
      />
      {s.hallazgosDestacados.length > 0 ? (
        <Tabla titulo="Hallazgos destacados" columnas={["Elemento", "Gravedad"]} filas={s.hallazgosDestacados.map((h) => [h.elemento, h.gravedad])} />
      ) : null}
      {s.coreWebVitals.length > 0 ? (
        <Tabla
          titulo="Velocidad percibida (Core Web Vitals)"
          columnas={["Dispositivo", "LCP (ms)", "INP (ms)", "CLS"]}
          filas={s.coreWebVitals.map((c) => [c.dispositivo, c.lcp === null ? "Sin dato" : formatearValor(c.lcp), c.inp === null ? "Sin dato" : formatearValor(c.inp), c.cls === null ? "Sin dato" : formatearValor(c.cls)])}
        />
      ) : null}
    </div>
  );
}

/**
 * Una sección del informe. Sin tarjeta: una regla la separa de la anterior y la cabecera lleva su frescura, para que
 * ningún dato de una fuente con retraso se lea como actual.
 */
export function SeccionInforme({ seccion }: { seccion: ReportSectionView }) {
  const id = `seccion-${seccion.seccion}`;
  return (
    <section aria-labelledby={id} className="mt-8 border-t border-linea pt-6">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={id} className="text-base font-semibold">
          {REPORT_SECTION_LABELS[seccion.seccion]}
        </h2>
        <Frescura frescura={seccion.frescura} />
      </div>
      <Contenido s={seccion} />
    </section>
  );
}
