import { AlertTriangle, CircleCheck, Clock, Unplug } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { InlineNotice } from "@/components/inline-notice";
import { EstadoVacio } from "@/components/seo/dato";
import { buttonVariants } from "@/components/ui/button";
import { formatearFecha, formatearFechaHora } from "@/lib/format";
import type { AdPlatform } from "@/shared/campaigns";
import { ETIQUETA_ESTADO_CUENTA, ETIQUETA_PLATAFORMA } from "@/shared/campanas-ui";

interface Cuenta {
  id: string;
  platform: AdPlatform;
  externalId: string;
  currency: string;
  timeZone: string;
  status: string;
  checkedAt: string | Date | null;
  connection: { status: string; tokenExpiresAt: string | Date | null } | null;
  datosExternos: { displayName: string | null };
}

/** Estado de la cuenta con texto e icono: activa, con error, revocada o con la fecha en que caduca su token. */
function Estado({ c }: { c: Cuenta }) {
  const caduca = c.connection?.tokenExpiresAt ? new Date(c.connection.tokenExpiresAt) : null;
  if (c.connection?.status === "revocada" || c.status === "revocada") return <span className="inline-flex items-center gap-1.5 font-medium text-error"><Unplug className="size-4" aria-hidden="true" />Revocada</span>;
  if (c.connection?.status === "error" || c.status === "error") return <span className="inline-flex items-center gap-1.5 font-medium text-error"><AlertTriangle className="size-4" aria-hidden="true" />Con error</span>;
  if (caduca) {
    return <span className="inline-flex items-center gap-1.5 font-medium"><Clock className="size-4" aria-hidden="true" />Caduca el {formatearFecha(caduca.toISOString())}</span>;
  }
  return <span className="inline-flex items-center gap-1.5 font-medium"><CircleCheck className="size-4" aria-hidden="true" />{ETIQUETA_ESTADO_CUENTA[c.status] ?? c.status}</span>;
}

/** Cuentas de anuncios ligadas a la web, con moneda, zona del día y estado de la conexión. */
export function CuentasCampanas({ webId, cuentas }: { webId: string; cuentas: Cuenta[] }) {
  return (
    <div className="flex flex-col gap-4">
      <InlineNotice nivel="info">
        Las cuentas se conectan y se ligan a la web desde Conexiones. Aquí ves su estado; los importes se leen en la moneda de cada cuenta y los totales se convierten a euros con el tipo del BCE.
      </InlineNotice>
      {cuentas.length === 0 ? (
        <EstadoVacio titulo="Esta web no tiene cuentas de anuncios">
          <p>Conecta Google Ads, Meta o TikTok y liga la cuenta a esta web para ver sus campañas.</p>
          <Link to="/webs/$webId/conexiones" params={{ webId }} search={{ google: undefined }} className={buttonVariants({ variant: "secondary", size: "sm", className: "mt-3" })}>Ir a Conexiones</Link>
        </EstadoVacio>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {cuentas.map((c) => (
            <li key={c.id} className="rounded-md border border-linea bg-panel p-4">
              <h2 className="font-semibold">{ETIQUETA_PLATAFORMA[c.platform]}</h2>
              <p>{c.datosExternos.displayName ?? c.externalId}</p>
              <p className="font-mono text-tenue">{c.externalId}</p>
              <dl className="mt-2 grid grid-cols-2 gap-2">
                <div><dt className="text-tenue">Moneda</dt><dd className="font-mono">{c.currency}</dd></div>
                <div><dt className="text-tenue">Zona del día</dt><dd className="font-mono">{c.timeZone}</dd></div>
                <div><dt className="text-tenue">Estado</dt><dd><Estado c={c} /></dd></div>
                <div><dt className="text-tenue">Comprobada</dt><dd>{c.checkedAt ? formatearFechaHora(new Date(c.checkedAt).toISOString()) : "Nunca"}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
