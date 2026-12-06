import { Link } from "@tanstack/react-router";
import { BellRing } from "lucide-react";
import { ModuleChips } from "@/components/module-chips";
import { LogoWeb } from "@/components/webs/logo-web";
import { formatearFechaHora } from "@/lib/format";
import type { CrmdevWebUi, EstadoWebUi, ModuloWeb } from "@/shared/ui-contract";

/** Lo mínimo que necesita una fila: la usan el listado de webs y la tabla de la portada de inicio. */
export interface FilaWeb {
  id: string;
  name: string;
  domain: string;
  modules: ModuloWeb[];
  lastReadAt: string | null;
  estado: EstadoWebUi;
  alertasSinVer: number;
  crmdev?: CrmdevWebUi | null;
  /** Solo el listado completo pinta la columna «Cambio»; en la portada se omite. */
  createdAt?: string;
  updatedAt?: string;
}

export const TEXTO_ESTADO: Record<EstadoWebUi, string> = {
  al_dia: "Al día",
  desfasado: "Desfasado",
  sin_datos: "Sin datos",
  error: "Con error",
  desconectada: "Desconectada",
  sin_fuentes: "Sin fuentes",
};

function nombreLogo(web: FilaWeb): string {
  return web.crmdev?.clientName ?? web.crmdev?.projectName ?? web.name;
}

function Lectura({ web }: { web: FilaWeb }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <span className="font-medium">{TEXTO_ESTADO[web.estado]}</span>
      {web.alertasSinVer > 0 ? (
        <span className="inline-flex items-center gap-1 text-sm font-medium text-ambar-texto">
          <BellRing className="size-4" aria-hidden="true" />
          {web.alertasSinVer} {web.alertasSinVer === 1 ? "alerta sin ver" : "alertas sin ver"}
        </span>
      ) : null}
    </span>
  );
}

function Cambio({ web }: { web: FilaWeb }) {
  if (!web.updatedAt) return null;
  const alta = web.createdAt === web.updatedAt;
  return (
    <span className="inline-flex items-center gap-x-2">
      <span className="font-medium">{alta ? "Alta" : "Cambio"}</span>
      <span className="font-mono text-xs text-tenue">{formatearFechaHora(web.updatedAt)}</span>
    </span>
  );
}

function UltimaLectura({ web }: { web: FilaWeb }) {
  return web.lastReadAt ? (
    <span className="font-mono text-sm">{formatearFechaHora(web.lastReadAt)}</span>
  ) : (
    <span className="font-sans text-tenue">Sin lecturas</span>
  );
}

function NombreWeb({ web, className }: { web: FilaWeb; className?: string }) {
  return (
    <div className="flex items-center gap-2">
      {web.crmdev ? <LogoWeb logo={web.crmdev.logo} nombre={nombreLogo(web)} /> : null}
      <div className={className ? `min-w-0 ${className}` : "min-w-0"}>
        <Link
          to="/webs/$webId"
          params={{ webId: web.id }}
          search={{ fuente: undefined }}
          className="block max-w-32 truncate underline-offset-4 hover:underline xl:max-w-48"
          title={web.name}
        >
          {web.name}
        </Link>
        {web.crmdev?.clientName ? (
          <span className="block max-w-32 truncate text-xs font-normal text-tenue xl:max-w-48" title={web.crmdev.clientName}>
            {web.crmdev.clientName}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Tabla de webs (desde `md`) con su pareja de bloques en móvil. `compacta` deja las columnas justas para la
 * portada de inicio: web, última lectura y cambio.
 */
export function TablaWebs({ webs, compacta = false }: { webs: FilaWeb[]; compacta?: boolean }) {
  return (
    <>
      <div className="hidden overflow-x-auto rounded-md border border-linea bg-panel md:block">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">{compacta ? "Webs con el último cambio más reciente" : "Webs ordenadas por último cambio"}</caption>
          <thead>
            <tr className="h-9 text-xs font-medium text-tenue">
              <th scope="col" className="border-b border-linea px-3 whitespace-nowrap">Web</th>
              {compacta ? null : <th scope="col" className="border-b border-linea px-3 whitespace-nowrap">Dominio</th>}
              {compacta ? null : <th scope="col" className="border-b border-linea px-3 whitespace-nowrap">Módulos</th>}
              <th scope="col" className="border-b border-linea px-3 whitespace-nowrap">Última lectura</th>
              <th scope="col" className="border-b border-linea px-3 whitespace-nowrap">Lectura</th>
              {compacta ? null : <th scope="col" className="border-b border-linea px-3 whitespace-nowrap">Cambio</th>}
            </tr>
          </thead>
          <tbody>
            {webs.map((web) => (
              <tr key={web.id} className="fila-web h-11">
                <th scope="row" className="px-3 font-semibold whitespace-nowrap">
                  <NombreWeb web={web} />
                </th>
                {compacta ? null : (
                  <td className="px-3 font-mono text-sm whitespace-nowrap">
                    <span className="block max-w-36 truncate xl:max-w-60" title={web.domain}>{web.domain}</span>
                  </td>
                )}
                {compacta ? null : (
                  <td className="px-3"><ModuleChips modules={web.modules} enUnaLinea /></td>
                )}
                <td className="px-3 whitespace-nowrap"><UltimaLectura web={web} /></td>
                <td className="px-3 whitespace-nowrap"><Lectura web={web} /></td>
                {compacta ? null : <td className="px-3 whitespace-nowrap"><Cambio web={web} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-3 md:hidden">
        {webs.map((web) => (
          <li key={web.id} className="bloque-web p-4">
            <NombreWeb web={web} className="text-lg font-semibold" />
            <p className="mt-1 font-mono text-sm">{web.domain}</p>
            <dl className="mt-3 grid gap-2">
              {compacta ? null : (
                <div>
                  <dt className="text-xs font-medium text-tenue">Módulos</dt>
                  <dd className="mt-1"><ModuleChips modules={web.modules} /></dd>
                </div>
              )}
              <div>
                <dt className="text-xs font-medium text-tenue">Última lectura</dt>
                <dd><UltimaLectura web={web} /></dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-tenue">Lectura</dt>
                <dd><Lectura web={web} /></dd>
              </div>
              {compacta ? null : (
                <div>
                  <dt className="text-xs font-medium text-tenue">Cambio</dt>
                  <dd><Cambio web={web} /></dd>
                </div>
              )}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}