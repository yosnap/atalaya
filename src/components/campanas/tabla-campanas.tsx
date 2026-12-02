import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { EstadoVacio } from "@/components/seo/dato";
import { buttonVariants } from "@/components/ui/button";
import { ETIQUETA_ESTADO_CAMPANA, ETIQUETA_PLATAFORMA, SEGMENTO_PLATAFORMA, type RangoCampanas } from "@/shared/campanas-ui";
import type { CAMPAIGN_ORDERS } from "@/shared/campaigns-api-schema";
import type { AdPlatform } from "@/shared/campaigns";
import { formatearFecha } from "@/lib/format";
import { formatearDecimal, formatearDinero, formatearEntero, formatearEuros, formatearRoas } from "./formato";

export interface LineaCampana {
  id: string | null;
  externalId: string;
  platform: AdPlatform;
  status: string | null;
  currency: string;
  kpis: { spend: number; clicks: number; conversions: number; cpa: number | null; roas: number | null };
  eur: { spend: number | null; unconverted: boolean; rateDate?: string | null };
  datosExternos: { name: string };
}

interface Propiedades {
  webId: string;
  lineas: LineaCampana[];
  total: number;
  pagina: number;
  tamano: number;
  rango: RangoCampanas | undefined;
  orden: (typeof CAMPAIGN_ORDERS)[number] | undefined;
  /** Plataforma fija de la pantalla; en el resumen se pinta una columna de plataforma. */
  plataforma?: string;
}

/** Tabla de campañas ordenada y paginada por la URL. El nombre es texto externo y se pinta como texto. */
export function TablaCampanas({ webId, lineas, total, pagina, tamano, rango, orden, plataforma }: Propiedades) {
  if (lineas.length === 0) {
    return (
      <EstadoVacio titulo="Todavía no hay campañas con datos">
        Cuando la cuenta de anuncios esté ligada a esta web y se lea el primer día, las campañas saldrán aquí.
      </EstadoVacio>
    );
  }
  const paginas = Math.max(1, Math.ceil(total / tamano));
  const destino = (p: number) => ({ rango, orden, pagina: p > 1 ? p : undefined });
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-md border border-linea">
        <table className="w-full min-w-[44rem] text-left">
          <caption className="sr-only">Campañas de la web con gasto, conversiones, CPA y ROAS del periodo</caption>
          <thead className="bg-panel text-tenue">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">Campaña</th>
              {plataforma ? null : <th scope="col" className="px-3 py-2 font-medium">Plataforma</th>}
              <th scope="col" className="px-3 py-2 font-medium">Estado</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Gasto (cuenta)</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Gasto (EUR)</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Conversiones</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">CPA</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">ROAS</th>
            </tr>
          </thead>
          <tbody>
            {lineas.map((l) => (
              <tr key={`${l.platform}:${l.externalId}`} className="border-t border-linea">
                <th scope="row" className="px-3 py-2 font-medium">
                  <Link to="/webs/$webId/campanas/campana/$plataforma/$campanaId" params={{ webId, plataforma: SEGMENTO_PLATAFORMA[l.platform], campanaId: l.externalId }} search={{ rango }} className="inline-flex min-h-11 items-center underline-offset-2 hover:underline">
                    {l.datosExternos.name}
                  </Link>
                </th>
                {plataforma ? null : <td className="px-3 py-2">{ETIQUETA_PLATAFORMA[l.platform]}</td>}
                <td className="px-3 py-2">{l.status ? (ETIQUETA_ESTADO_CAMPANA[l.status] ?? l.status) : "Sin dato"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatearDinero(l.kpis.spend, l.currency)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatearEuros(l.eur.spend, l.eur.unconverted)}{l.eur.rateDate ? <span className="block text-tenue">Tipo del {formatearFecha(l.eur.rateDate)}</span> : null}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatearDecimal(l.kpis.conversions)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{l.kpis.conversions === 0 ? "Sin conversiones" : formatearDinero(l.kpis.cpa, l.currency)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatearRoas(l.kpis.roas)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <nav aria-label="Paginación de campañas" className="flex items-center justify-between gap-3">
        <p className="text-tenue">
          {formatearEntero(total)} campañas · página {pagina} de {paginas}
        </p>
        <div className="flex gap-2">
          {pagina > 1 ? (
            <Link to="." search={destino(pagina - 1)} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <ChevronLeft aria-hidden="true" />
              Anterior
            </Link>
          ) : null}
          {pagina < paginas ? (
            <Link to="." search={destino(pagina + 1)} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Siguiente
              <ChevronRight aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </nav>
    </div>
  );
}
