import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { ConexionesAnuncios } from "@/components/campanas/conexiones-anuncios";
import { Desvincular } from "@/components/conexiones/desvincular";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { VinculoCrmdev } from "@/components/crmdev/vinculo-crmdev";
import { VinculoFuente } from "@/components/conexiones/vinculo-fuente";
import { VinculoGoogle } from "@/components/conexiones/vinculo-google";
import { VinculoClarity, VinculoCloudflare } from "@/components/conexiones/vinculo-token";
import { ErrorPanel } from "@/components/error-panel";
import { InlineNotice } from "@/components/inline-notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { unwrap } from "@/lib/app-error";
import { conexionesQuery } from "@/lib/queries";
import { comprobarAhora } from "@/server/ui/ficha-functions";
import { ETIQUETA_FUENTE } from "@/shared/ui-contract";

const RESULTADOS_GOOGLE = ["conectada", "parcial", "denegada", "error", "modulo_apagado", "no_configurado"] as const;
type ResultadoGoogle = (typeof RESULTADOS_GOOGLE)[number];

export const Route = createFileRoute("/_panel/webs/$webId/conexiones")({
  validateSearch: (entrada: Record<string, unknown>): { google?: ResultadoGoogle } => ({
    google: RESULTADOS_GOOGLE.find((r) => r === entrada.google),
  }),
  head: () => ({ meta: [{ title: "Conexiones de la web · Atalaya" }] }),
  component: Conexiones,
});

const AVISO_GOOGLE: Record<ResultadoGoogle, { nivel: "info" | "aviso" | "error"; texto: string }> = {
  conectada: { nivel: "info", texto: "Cuenta de Google conectada. Ya puedes elegir qué recurso enlazar." },
  parcial: { nivel: "aviso", texto: "Google concedió solo parte de los permisos. Vuelve a conectar y marca todos para leer todas las fuentes." },
  denegada: { nivel: "aviso", texto: "Has cancelado el acceso a Google. No se ha guardado nada." },
  error: { nivel: "error", texto: "Google no ha completado la conexión. Inténtalo de nuevo." },
  modulo_apagado: { nivel: "aviso", texto: "El módulo de analíticas está apagado para esta web o este espacio." },
  no_configurado: { nivel: "error", texto: "La conexión con Google no está configurada en este servidor." },
};

const ESTADO_CONEXION: Record<string, string> = { active: "Activa", error: "Con error", revoked: "Revocada" };

function Conexiones() {
  const { webId } = Route.useParams();
  const { google } = Route.useSearch();
  const cliente = useQueryClient();
  const consulta = useQuery(conexionesQuery(webId));
  const comprobar = useMutation({
    mutationFn: async () => unwrap(await comprobarAhora({ data: { siteId: webId } })),
    onSuccess: async (r) => {
      toast.success(r.solicitadas === 0 ? "No hay fuentes activas que leer." : `Lectura pedida para ${r.solicitadas} ${r.solicitadas === 1 ? "fuente" : "fuentes"}.`);
      await cliente.invalidateQueries({ queryKey: ["ficha", webId] });
    },
    onError: (e) => void aErrorDeFormulario(e, "No hemos podido pedir la lectura. Inténtalo de nuevo."),
  });

  if (consulta.isPending) return <Skeleton className="h-40 w-full" role="status" aria-label="Cargando las conexiones" />;
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se han podido cargar las conexiones" />;
  const { conexiones, cuentasGoogle, googleConfigurado, puedeGestionar } = consulta.data;
  const volver = `/webs/${webId}/conexiones`;
  const de = (source: string) => conexiones.find((c) => c.source === source);
  const aviso = google ? AVISO_GOOGLE[google] : undefined;

  const bloque = (source: "ga4" | "gtm" | "search_console" | "cloudflare" | "clarity") => {
    const c = de(source);
    const activa = c?.status === "active";
    return (
      <section key={source} aria-labelledby={`t-${source}`} className="rounded-md border border-linea bg-panel p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 id={`t-${source}`} className="text-lg font-semibold">{ETIQUETA_FUENTE[source]}</h3>
            {c ? (
              <p className="text-tenue">
                {ESTADO_CONEXION[c.status] ?? c.status}
                {c.label ? <> · <span className="font-mono">{c.label}</span></> : null}
                {c.lastErrorCode ? <> · fallo {c.lastErrorCode}</> : null}
              </p>
            ) : (
              <p className="text-tenue">Sin enlazar.</p>
            )}
          </div>
          {c && puedeGestionar ? <Desvincular siteId={webId} connectionId={c.id} source={source} /> : null}
        </div>
        {puedeGestionar ? (
          <VinculoFuente activa={activa} nombre={ETIQUETA_FUENTE[source] ?? source}>
            {source === "cloudflare" ? <VinculoCloudflare siteId={webId} />
            : source === "clarity" ? <VinculoClarity siteId={webId} />
            : cuentasGoogle.some((a) => a.status === "activa") ? <VinculoGoogle siteId={webId} source={source} cuentas={cuentasGoogle} />
            : <p className="mt-3 text-tenue">Conecta primero una cuenta de Google.</p>}
          </VinculoFuente>
        ) : null}
      </section>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {aviso ? <InlineNotice nivel={aviso.nivel}>{aviso.texto}</InlineNotice> : null}
      {!puedeGestionar ? <InlineNotice nivel="info">Solo los gestores del espacio pueden cambiar las conexiones.</InlineNotice> : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {puedeGestionar ? (
            googleConfigurado ? (
              <a href={`/api/conexiones/google/iniciar?volver=${encodeURIComponent(volver)}`} className={buttonVariants({ variant: "secondary" })}>
                {cuentasGoogle.length > 0 ? "Reconectar Google" : "Conectar Google"}
              </a>
            ) : (
              <p className="text-tenue">Google no está configurado en este servidor.</p>
            )
          ) : null}
          {cuentasGoogle.map((a) => (
            <span key={a.id} className="font-mono text-sm text-tenue">{a.email ?? a.label} ({a.status})</span>
          ))}
        </div>
        {puedeGestionar ? (
          <Button variant="secondary" disabled={comprobar.isPending} onClick={() => comprobar.mutate()}>
            <RefreshCw aria-hidden="true" />
            {comprobar.isPending ? "Pidiendo…" : "Comprobar ahora"}
          </Button>
        ) : null}
      </div>

      <section aria-labelledby="t-crmdev-web" className="rounded-md border border-linea bg-panel p-4">
        <h3 id="t-crmdev-web" className="text-lg font-semibold">Cliente y proyecto en CRMDev</h3>
        <VinculoCrmdev siteId={webId} puedeGestionar={puedeGestionar} />
      </section>

      <div className="flex flex-col gap-4">{(["ga4", "gtm", "search_console", "cloudflare", "clarity"] as const).map(bloque)}</div>

      <section aria-labelledby="t-anuncios" className="flex flex-col gap-3">
        <h3 id="t-anuncios" className="text-lg font-semibold">Plataformas de anuncios</h3>
        <ConexionesAnuncios siteId={webId} />
      </section>
    </div>
  );
}
