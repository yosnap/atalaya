import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ConexionesAnuncios } from "@/components/campanas/conexiones-anuncios";
import { CuentasCampanas } from "@/components/campanas/cuentas-campanas";
import { SeccionCampanas } from "@/components/campanas/seccion-campanas";
import { InlineNotice } from "@/components/inline-notice";
import { campanasCuentasQuery } from "@/lib/queries";
import { AVISO_RESULTADO_GOOGLE_ADS, AVISO_RESULTADO_TIKTOK, RESULTADOS_ADS_GOOGLE, RESULTADOS_ADS_TIKTOK } from "@/shared/anuncios-ui";

type ResultadoGoogleAds = (typeof RESULTADOS_ADS_GOOGLE)[number];
type ResultadoTikTok = (typeof RESULTADOS_ADS_TIKTOK)[number];

export const Route = createFileRoute("/_panel/webs/$webId/campanas/cuentas")({
  validateSearch: (e: Record<string, unknown>): { google?: ResultadoGoogleAds; tiktok?: ResultadoTikTok } => ({
    google: RESULTADOS_ADS_GOOGLE.find((r) => r === e.google),
    tiktok: RESULTADOS_ADS_TIKTOK.find((r) => r === e.tiktok),
  }),
  head: () => ({ meta: [{ title: "Cuentas · Campañas · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { webId } = Route.useParams();
  const { google, tiktok } = Route.useSearch();
  const consulta = useQuery(campanasCuentasQuery(webId));
  const aviso = google ? AVISO_RESULTADO_GOOGLE_ADS[google] : tiktok ? AVISO_RESULTADO_TIKTOK[tiktok] : undefined;
  return (
    <div className="flex flex-col gap-6">
      {aviso ? <InlineNotice nivel={aviso.nivel}>{aviso.texto}</InlineNotice> : null}
      <SeccionCampanas
        consulta={consulta}
        cargando="Cargando las cuentas de anuncios"
        error="No se han podido cargar las cuentas de anuncios"
        hijos={(datos) => <CuentasCampanas cuentas={datos.cuentas} />}
      />
      <section aria-labelledby="conexiones-ads" className="flex flex-col gap-3">
        <h2 id="conexiones-ads" className="text-lg font-semibold">Conexiones de anuncios</h2>
        <ConexionesAnuncios siteId={webId} />
      </section>
    </div>
  );
}
