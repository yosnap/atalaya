import { Link } from "@tanstack/react-router";
import { buttonVariants } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import type { ProblemasSeoUi } from "@/server/ui/seo-functions";
import { SEO_ISSUE_SEVERITIES, SEO_ISSUE_STATUSES } from "@/shared/seo";
import { TODOS, esFiltroEstado, esFiltroGravedad, type FiltroEstado, type FiltroGravedad } from "@/shared/seo-ui";
import { EstadoVacio } from "./dato";
import { ETIQUETA_GRAVEDAD, formatearDia, formatearEntero } from "./formato";

const ESTADOS = [{ value: TODOS, label: "Todos los estados" }, ...SEO_ISSUE_STATUSES.map((e) => ({ value: e, label: e === "abierto" ? "Abiertos" : "Resueltos" }))];
const GRAVEDADES = [{ value: TODOS, label: "Todas las gravedades" }, ...SEO_ISSUE_SEVERITIES.map((g) => ({ value: g, label: ETIQUETA_GRAVEDAD[g] ?? g }))];

interface Propiedades {
  webId: string;
  datos: ProblemasSeoUi;
  estado: FiltroEstado;
  gravedad: FiltroGravedad;
  cursor: string | undefined;
  onFiltro: (cambio: { estado?: FiltroEstado; gravedad?: FiltroGravedad }) => void;
}

/** Problemas de SEO con filtros en la URL y paginación por cursor. El detalle de fuera se muestra como texto. */
export function ProblemasSeo({ webId, datos, estado, gravedad, cursor, onFiltro }: Propiedades) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <div className="w-60">
          <Select aria-label="Filtrar por estado" value={estado} onValueChange={(v) => { if (esFiltroEstado(v)) onFiltro({ estado: v }); }} options={ESTADOS} />
        </div>
        <div className="w-60">
          <Select aria-label="Filtrar por gravedad" value={gravedad} onValueChange={(v) => { if (esFiltroGravedad(v)) onFiltro({ gravedad: v }); }} options={GRAVEDADES} />
        </div>
      </div>
      {datos.problemas.length === 0 ? (
        <EstadoVacio titulo="No hay problemas con estos filtros">Si aún no has hecho ninguna auditoría, los problemas aparecerán al terminar la primera.</EstadoVacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <caption className="sr-only">Problemas de SEO detectados</caption>
            <thead>
              <tr className="border-b border-linea text-tenue">
                <th scope="col" className="py-2 pr-3 font-medium">Página</th>
                <th scope="col" className="px-3 py-2 font-medium">Comprobación</th>
                <th scope="col" className="px-3 py-2 font-medium">Gravedad</th>
                <th scope="col" className="px-3 py-2 font-medium">Estado</th>
                <th scope="col" className="py-2 pl-3 font-medium">Visto por última vez</th>
              </tr>
            </thead>
            <tbody>
              {datos.problemas.map((p) => (
                <tr key={p.id} className="border-b border-linea align-top">
                  <th scope="row" className="max-w-[26rem] py-2 pr-3 font-normal">
                    <span className="block truncate" title={p.datosExternos.url}>{p.datosExternos.url}</span>
                    {p.datosExternos.detail && p.datosExternos.detail !== "{}" ? <span className="block truncate text-tenue" title={p.datosExternos.detail}>{p.datosExternos.detail}</span> : null}
                  </th>
                  <td className="px-3 py-2">{p.checkCode}</td>
                  <td className="px-3 py-2">{ETIQUETA_GRAVEDAD[p.severity] ?? p.severity}</td>
                  <td className="px-3 py-2">{p.status === "abierto" ? "Abierto" : "Resuelto"}</td>
                  <td className="py-2 pl-3">{formatearDia(p.lastSeenAt.slice(0, 10))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-tenue">Abiertos ahora: {SEO_ISSUE_SEVERITIES.map((g) => `${ETIQUETA_GRAVEDAD[g]} ${formatearEntero(datos.abiertos[g] ?? 0)}`).join(" · ")}</p>
        {cursor ? <Link to="/webs/$webId/seo/problemas" params={{ webId }} search={{ estado: estado === "abierto" ? undefined : estado, gravedad: gravedad === TODOS ? undefined : gravedad, cursor: undefined }} className={buttonVariants({ variant: "secondary", size: "sm" })}>Volver al principio</Link> : null}
        {datos.siguiente ? <Link to="/webs/$webId/seo/problemas" params={{ webId }} search={{ estado: estado === "abierto" ? undefined : estado, gravedad: gravedad === TODOS ? undefined : gravedad, cursor: datos.siguiente }} className={buttonVariants({ variant: "secondary", size: "sm" })}>Siguientes</Link> : null}
      </div>
    </div>
  );
}
