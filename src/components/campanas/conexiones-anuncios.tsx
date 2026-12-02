import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CircleCheck, Clock, Unplug } from "lucide-react";
import { Confirmar } from "@/components/alertas/confirmar";
import { ErrorPanel } from "@/components/error-panel";
import { InlineNotice } from "@/components/inline-notice";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { anunciosWebQuery } from "@/lib/queries";
import type { AnunciosWebUi, ProveedorAnunciosUi } from "@/shared/anuncios-ui";
import { AD_PLATFORMS, type AdPlatform } from "@/shared/campaigns";
import { ETIQUETA_PLATAFORMA } from "@/shared/campanas-ui";
import { desconectarGoogleAds, desconectarMeta, desconectarTikTok } from "@/server/ui/anuncios-functions";
import { MetaTokenForm } from "./meta-token-form";
import { useEscrituraCampanas } from "./use-escritura-campanas";
import { VincularCuenta } from "./vincular-cuenta";

const DESCONECTAR = { google_ads: desconectarGoogleAds, meta_ads: desconectarMeta, tiktok_ads: desconectarTikTok };
const AVISO_DESCONEXION: Record<AdPlatform, string> = {
  google_ads: "Desconecta la cuenta de Google completa, también las fuentes de analíticas que use. Las métricas ya leídas se conservan.",
  meta_ads: "Se borra el token guardado. Las métricas ya leídas se conservan.",
  tiktok_ads: "Se revoca el acceso a TikTok. Las métricas ya leídas se conservan.",
};

function EstadoProveedor({ p }: { p: ProveedorAnunciosUi }) {
  if (p.status === "revocada") return <span className="inline-flex items-center gap-1.5 font-medium"><Unplug className="size-4" aria-hidden="true" />Revocada</span>;
  if (p.status === "error") return <span className="inline-flex items-center gap-1.5 font-medium text-error"><AlertTriangle className="size-4" aria-hidden="true" />Con error: vuelve a conectar</span>;
  if (p.tokenPorCaducar) return <span className="inline-flex items-center gap-1.5 font-medium"><Clock className="size-4" aria-hidden="true" />El token caduca pronto{p.tokenExpiresAt ? ` (${p.tokenExpiresAt.slice(0, 10)})` : ""}: vuelve a conectar</span>;
  return <span className="inline-flex items-center gap-1.5 font-medium"><CircleCheck className="size-4" aria-hidden="true" />Activa</span>;
}

function Desconectar({ siteId, p }: { siteId: string; p: ProveedorAnunciosUi }) {
  const accion = DESCONECTAR[p.platform];
  const { mutacion } = useEscrituraCampanas(siteId, (accountId: string) => accion({ data: { accountId } }), "Cuenta desconectada.", "No hemos podido desconectar la cuenta.");
  const nombre = ETIQUETA_PLATAFORMA[p.platform];
  return <Confirmar etiqueta="Desconectar" ariaLabel={`Desconectar ${nombre} (${p.label})`} titulo={`¿Desconectar ${nombre}?`} descripcion={AVISO_DESCONEXION[p.platform]} accion="Desconectar" pendiente={mutacion.isPending} onConfirmar={() => mutacion.mutate(p.id)} />;
}

function Plataforma({ siteId, plataforma, datos, alCambiar }: { siteId: string; plataforma: AdPlatform; datos: AnunciosWebUi; alCambiar: () => Promise<unknown> }) {
  const nombre = ETIQUETA_PLATAFORMA[plataforma];
  const proveedores = datos.proveedores.filter((p) => p.platform === plataforma);
  const vivos = proveedores.filter((p) => p.status !== "revocada");
  const gestiona = datos.puedeGestionar && datos.moduloActivo;
  const volver = encodeURIComponent(`/webs/${siteId}/campanas/cuentas`);
  const enlace = plataforma === "google_ads" ? `/api/conexiones/google-ads/iniciar?volver=${volver}` : `/api/conexiones/tiktok/iniciar?volver=${volver}`;
  return (
    <section aria-labelledby={`ads-${plataforma}`} className="rounded-md border border-linea bg-panel p-4">
      <h3 id={`ads-${plataforma}`} className="text-lg font-semibold">{nombre}</h3>
      {!datos.configurado[plataforma] ? <p className="mt-2 text-tenue">Desactivado en este servidor: faltan las credenciales de la aplicación.</p> : null}
      {vivos.length === 0 && datos.configurado[plataforma] ? <p className="mt-2 text-tenue">Sin conectar.</p> : null}
      {vivos.map((p) => (
        <div key={p.id} className="mt-3 border-t border-linea pt-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="font-medium">{p.email ?? p.label}</p><p className="text-tenue"><EstadoProveedor p={p} /></p></div>
            {gestiona ? <Desconectar siteId={siteId} p={p} /> : null}
          </div>
          {gestiona ? <VincularCuenta siteId={siteId} proveedor={p} cuentas={datos.cuentas} alCambiar={alCambiar} /> : null}
        </div>
      ))}
      {plataforma === "meta_ads" ? <p className="mt-3 text-tenue">En Meta, las conversiones son la suma de todas las acciones que informa la cuenta, no solo las de compra.</p> : null}
      {gestiona && datos.configurado[plataforma] && plataforma === "meta_ads" ? <div className="mt-3"><MetaTokenForm alConectar={alCambiar} /></div> : null}
      {gestiona && datos.configurado[plataforma] && plataforma !== "meta_ads" ? (
        <div className="mt-3 flex max-w-xl flex-col gap-3">
          {plataforma === "google_ads" ? <InlineNotice nivel="info">{datos.avisoModoPruebaGoogle}</InlineNotice> : null}
          <div><a href={enlace} className={buttonVariants({ variant: "secondary" })}>{vivos.length > 0 ? `Volver a conectar ${nombre}` : `Conectar ${nombre}`}</a></div>
        </div>
      ) : null}
    </section>
  );
}

/** Conexiones de Google Ads, Meta y TikTok de la web: conectar, desconectar, descubrir y ligar cuentas. */
export function ConexionesAnuncios({ siteId }: { siteId: string }) {
  const cliente = useQueryClient();
  const consulta = useQuery(anunciosWebQuery(siteId));
  const alCambiar = () => cliente.invalidateQueries({ queryKey: ["campanas", siteId] });
  if (consulta.isPending) return <Skeleton className="h-40 w-full" role="status" aria-label="Cargando las conexiones de anuncios" />;
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se han podido cargar las conexiones de anuncios" />;
  const datos = consulta.data;
  return (
    <div className="flex flex-col gap-4">
      {!datos.moduloActivo ? <InlineNotice nivel="aviso">El módulo de campañas está apagado para esta web: no se puede conectar ni leer nada.</InlineNotice> : null}
      {!datos.puedeGestionar ? <InlineNotice nivel="info">Solo el propietario y los administradores pueden conectar o desconectar cuentas de anuncios.</InlineNotice> : null}
      {AD_PLATFORMS.map((p) => <Plataforma key={p} siteId={siteId} plataforma={p} datos={datos} alCambiar={alCambiar} />)}
    </div>
  );
}
