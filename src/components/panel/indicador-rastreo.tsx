import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { contadoresBarraQuery } from "@/lib/queries";
import { rastreoEnCurso } from "@/shared/contadores-barra";

/**
 * Indicador vivo del rastreo en curso bajo la cabecera: barra fina y texto con enlace a la auditoría. Sin porcentaje
 * (mientras el proveedor rastrea) la barra es indeterminada; cuando hay páginas rastreadas, muestra el avance real.
 * Solo gestores: es quien lanza y ve los rastreos. Se actualiza solo mientras haya un rastreo vivo.
 */
export function IndicadorRastreo({ webId, esGestor }: { webId: string; esGestor: boolean }) {
  const consulta = useQuery({ ...contadoresBarraQuery(webId), enabled: esGestor });
  const rastreo = consulta.data?.rastreo;
  if (!esGestor || !rastreoEnCurso(rastreo)) return null;
  const conAvance = rastreo.maximo > 0 && rastreo.paginas > 0;
  const porcentaje = conAvance ? Math.min(100, Math.round((rastreo.paginas / rastreo.maximo) * 100)) : null;
  return (
    <div data-rastreo-en-curso>
      <div
        role="progressbar"
        aria-label="Progreso del rastreo"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={porcentaje ?? undefined}
        aria-valuetext={porcentaje === null ? "Rastreando" : `${rastreo.paginas} de ${rastreo.maximo} páginas`}
        className={`h-1 w-full overflow-hidden bg-info-fondo ${porcentaje === null ? "progreso-indeterminado" : ""}`}
      >
        {porcentaje === null ? <span /> : <span className="block h-full bg-info" style={{ width: `${porcentaje}%` }} />}
      </div>
      <p className="flex items-center gap-2 border-b border-linea bg-info-fondo px-4 py-1.5 text-sm text-info md:px-8">
        <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
        {/* Solo este texto fijo es región viva: el avance cambia cada ciclo y no se anuncia. */}
        <span role="status">Rastreando…</span>
        {porcentaje === null ? null : <span>{`${rastreo.paginas} de ${rastreo.maximo} páginas`}</span>}
        <Link to="/webs/$webId/seo/auditoria" params={{ webId }} className="ml-auto inline-flex min-h-11 cursor-pointer items-center font-medium underline underline-offset-2 md:min-h-8">
          Ver auditoría
        </Link>
      </p>
    </div>
  );
}
