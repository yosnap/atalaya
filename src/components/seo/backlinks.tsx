import { Segmentado } from "@/components/ui/segmentado";
import type { BacklinksSeoUi } from "@/server/ui/competidores-functions";
import { Dato, EstadoVacio } from "./dato";
import { formatearEntero } from "./formato";

const formatearMes = (mes: string): string => new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${mes}-01T00:00:00Z`));

/** Variación respecto a la lectura anterior, o nota cuando no hay con qué comparar. */
const variacion = (actual: number, previo: number | undefined): string | undefined => {
  if (previo === undefined) return undefined;
  const d = actual - previo;
  return `${d >= 0 ? "+" : "−"}${formatearEntero(Math.abs(d))} frente al mes anterior`;
};

/** Backlinks de la web: lectura mensual guardada (resumen y principales dominios que enlazan). Solo panel. */
export function BacklinksSeo({ datos, onMes }: { datos: BacklinksSeoUi; onMes: (mes: string) => void }) {
  const l = datos.lectura;
  if (!l) {
    return <EstadoVacio titulo="Aún sin datos de backlinks">La primera lectura se hace el día 1 del mes siguiente. Esta pantalla solo muestra lo guardado: no consulta ni gasta nada.</EstadoVacio>;
  }
  const p = datos.anterior ?? undefined;
  return (
    <div className="flex flex-col gap-4">
      {datos.meses.length > 1 ? (
        <Segmentado etiqueta="Mes de la lectura" value={l.mes} onValueChange={onMes} opciones={datos.meses.slice(0, 6).map((m) => ({ value: m, etiqueta: formatearMes(m) }))} />
      ) : null}
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Dato titulo="Backlinks" nota={variacion(l.backlinks, p?.backlinks)}>{formatearEntero(l.backlinks)}</Dato>
        <Dato titulo="Dominios que enlazan" nota={variacion(l.referringDomains, p?.referringDomains)}>{formatearEntero(l.referringDomains)}</Dato>
        <Dato titulo="Páginas que enlazan">{l.referringPages === null ? "Sin dato" : formatearEntero(l.referringPages)}</Dato>
        <Dato titulo="Enlaces rotos">{l.brokenBacklinks === null ? "Sin dato" : formatearEntero(l.brokenBacklinks)}</Dato>
      </dl>
      {datos.dominios.length === 0 ? (
        <EstadoVacio titulo="Sin dominios guardados">La lectura de {formatearMes(l.mes)} no trajo dominios que enlacen.</EstadoVacio>
      ) : (
        <table className="tabla-densa w-full">
          <caption className="sr-only">Principales dominios que enlazan a la web</caption>
          <thead>
            <tr>
              <th scope="col" className="text-left">Dominio</th>
              <th scope="col" className="text-right">Rango</th>
              <th scope="col" className="text-right">Enlaces</th>
              <th scope="col" className="text-right">Spam</th>
            </tr>
          </thead>
          <tbody>
            {datos.dominios.map((d) => (
              <tr key={d.domain}>
                <th scope="row" className="text-left font-medium">{d.domain}</th>
                <td className="text-right">{d.rank === null ? "Sin dato" : formatearEntero(d.rank)}</td>
                <td className="text-right">{formatearEntero(d.backlinks)}</td>
                <td className="text-right">{d.spamScore === null ? "Sin dato" : formatearEntero(d.spamScore)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
