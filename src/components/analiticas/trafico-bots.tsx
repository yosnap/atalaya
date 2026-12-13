import { Link } from "@tanstack/react-router";
import { Plug } from "lucide-react";
import { ChartLine } from "@/components/chart-line";
import { diaLargo, type SerieLinea } from "@/components/chart-line-data";
import { InlineNotice } from "@/components/inline-notice";
import { Dato, Tarjeta } from "@/components/panel/tarjeta";
import { buttonVariants } from "@/components/ui/button";
import { Segmentado } from "@/components/ui/segmentado";
import { ETIQUETA_PERIODO, PERIODOS, type Periodo } from "@/shared/analiticas";
import type { TraficoBotsUi } from "@/shared/bots-ia";

const numero = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });
const porcentaje = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
/** Colores de serie del tema (variables de `app.css`), uno por familia. */
const COLORES = ["var(--serie-ga4)", "var(--serie-search-console)", "var(--serie-cloudflare)", "var(--serie-otra)", "var(--serie-posicion)", "var(--tenue)", "var(--linea-fuerte)"];

const pct = (parte: number, total: number) => (total > 0 ? `${porcentaje.format((parte / total) * 100)} %` : "Sin peticiones");

interface Propiedades {
  webId: string;
  datos: TraficoBotsUi;
  onPeriodo: (periodo: Periodo) => void;
}

/** Tráfico de IA y bots de la zona de Cloudflare de la web: KPIs, gráfica por familia y tabla. Días en UTC. */
export function TraficoBots({ webId, datos, onPeriodo }: Propiedades) {
  const periodo = (PERIODOS as readonly string[]).includes(datos.periodo) ? (datos.periodo as Periodo) : "30d";
  const filtros = (
    <Segmentado etiqueta="Periodo" value={periodo} onValueChange={onPeriodo} opciones={PERIODOS.map((p) => ({ value: p, etiqueta: ETIQUETA_PERIODO[p] }))} />
  );
  if (!datos.conectada || !datos.moduloActivo) {
    return (
      <div className="flex flex-col gap-4">
        {filtros}
        <InlineNotice nivel="aviso" title="Actualizar token de Cloudflare">
          <p>
            {datos.moduloActivo
              ? "Esta web no tiene una zona de Cloudflare enlazada, así que no hay tráfico de bots que mostrar. Enlaza la zona con un token que pueda leer las analíticas de la zona."
              : "El módulo de analíticas está apagado para esta web: no se lee nada de Cloudflare hasta que lo enciendas."}
          </p>
          <Link to="/webs/$webId/conexiones" params={{ webId }} search={{ google: undefined }} className={buttonVariants({ variant: "secondary", size: "sm", className: "mt-3" })}>
            <Plug aria-hidden="true" />
            Ir a Conexiones
          </Link>
        </InlineNotice>
      </div>
    );
  }
  const series: SerieLinea[] = datos.familias.map((f, i) => ({
    id: f.clave,
    nombre: f.nombre,
    baseDia: "UTC",
    color: COLORES[i % COLORES.length],
    puntos: f.serie,
  }));
  return (
    <div className="flex flex-col gap-4">
      {filtros}
      <header>
        <h2 className="text-base font-semibold">Tráfico de IA y bots</h2>
        <p className="text-tenue">
          Del <span className="font-mono">{diaLargo(datos.desde)}</span> al <span className="font-mono">{diaLargo(datos.hasta)}</span>. Cloudflare cuenta el día en <span className="font-mono">UTC</span>. El agente de usuario se
          puede falsificar: es una estimación, no una verificación.
        </p>
      </header>
      {datos.familias.length === 0 ? (
        <p className="text-tenue">No hay peticiones de bots en el periodo elegido. Si la zona es nueva, los datos llegan tras la primera lectura diaria.</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <section className="tarjeta" aria-label="Peticiones de bots">
              <Dato rotulo="Peticiones de bots" cifra={numero.format(datos.totalBots)} detalle={`de ${numero.format(datos.totalPeticiones)} peticiones de la zona`} />
            </section>
            <section className="tarjeta" aria-label="Peticiones de IA">
              <Dato rotulo="Peticiones de IA" cifra={numero.format(datos.totalIa)} detalle="GPTBot, ClaudeBot, PerplexityBot y otros rastreadores de IA" />
            </section>
            <section className="tarjeta" aria-label="Porcentaje del total">
              <Dato rotulo="Bots sobre el total" cifra={pct(datos.totalBots, datos.totalPeticiones)} detalle={`IA: ${pct(datos.totalIa, datos.totalPeticiones)}`} proporcion={datos.totalPeticiones > 0 ? (datos.totalBots / datos.totalPeticiones) * 100 : 0} />
            </section>
          </div>
          <ChartLine titulo="Peticiones por familia de bot" series={series} altura={260} />
          <Tarjeta titulo="Familias de bots" detalle="Peticiones del periodo por familia, de mayor a menor.">
            <table className="tabla-densa w-full">
              <caption className="sr-only">Peticiones del periodo por familia de bot</caption>
              <thead>
                <tr>
                  <th scope="col">Familia</th>
                  <th scope="col">Tipo</th>
                  <th scope="col" className="text-right">Peticiones</th>
                  <th scope="col" className="text-right">% de los bots</th>
                </tr>
              </thead>
              <tbody>
                {datos.familias.map((f) => (
                  <tr key={f.clave}>
                    <th scope="row" className="text-left font-normal">{f.nombre}</th>
                    <td>{f.ia ? "IA" : "Buscador y otros"}</td>
                    <td className="text-right">{numero.format(f.total)}</td>
                    <td className="text-right">{pct(f.total, datos.totalBots)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Tarjeta>
        </>
      )}
    </div>
  );
}
