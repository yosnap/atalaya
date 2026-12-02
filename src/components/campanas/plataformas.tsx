import { Link } from "@tanstack/react-router";
import { FreshnessBadge } from "@/components/freshness-badge";
import type { FreshnessState } from "@/server/sync/freshness";
import type { AdPlatform } from "@/shared/campaigns";
import { ETIQUETA_PLATAFORMA, SEGMENTO_PLATAFORMA, type RangoCampanas } from "@/shared/campanas-ui";
import { formatearFecha } from "@/lib/format";
import { formatearDecimal, formatearEuros } from "./formato";

interface Plataforma {
  platform: AdPlatform;
  currency: string;
  timeZone: string;
  kpis: { spend: number; conversions: number; cpa: number | null };
  eurSpend: number | null;
  unconverted: { currency: string; days: string[] }[];
  /** Días convertidos con el último tipo publicado (fin de semana o festivo). */
  carriedRates?: { currency: string; days: string[]; rateDate: string }[];
}

/** Una tarjeta por plataforma con su moneda, su zona de día y la frescura de su lectura. */
export function Plataformas({ webId, rango, plataformas, frescura }: { webId: string; rango: RangoCampanas | undefined; plataformas: Plataforma[]; frescura: Record<string, { ultimoDia: string | null; estado: string }> }) {
  return (
    <section aria-labelledby="plataformas-titulo" className="flex flex-col gap-3">
      <h2 id="plataformas-titulo" className="text-lg font-semibold">Plataformas</h2>
      <ul className="grid gap-3 md:grid-cols-3">
        {plataformas.map((p) => (
          <li key={p.platform} className="rounded-md border border-linea bg-panel p-4">
            <h3 className="font-semibold">
              <Link to="/webs/$webId/campanas/$plataforma" params={{ webId, plataforma: SEGMENTO_PLATAFORMA[p.platform] }} search={{ rango, orden: undefined, pagina: undefined }} className="inline-flex min-h-11 items-center underline-offset-2 hover:underline">
                {ETIQUETA_PLATAFORMA[p.platform]}
              </Link>
            </h3>
            <p className="text-tenue">
              Cuenta en <span className="font-mono">{p.currency}</span>, día en <span className="font-mono">{p.timeZone}</span>
            </p>
            <dl className="mt-2 grid grid-cols-2 gap-2">
              <div>
                <dt className="text-tenue">Gasto en euros</dt>
                <dd className="font-semibold">{formatearEuros(p.eurSpend, p.unconverted.length > 0)}</dd>
              </div>
              <div>
                <dt className="text-tenue">Conversiones</dt>
                <dd className="font-semibold">{formatearDecimal(p.kpis.conversions)}</dd>
              </div>
            </dl>
            {(p.carriedRates ?? []).map((c) => (
              <p key={c.currency} className="mt-2 text-tenue">
                Tipo del {formatearFecha(c.rateDate)} para {c.currency} en {c.days.length} {c.days.length === 1 ? "día" : "días"} sin tipo propio.
              </p>
            ))}
            {frescura[p.platform] ? <FreshnessBadge className="mt-2" estado={frescura[p.platform]!.estado as FreshnessState} ultimoDia={frescura[p.platform]!.ultimoDia} /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
