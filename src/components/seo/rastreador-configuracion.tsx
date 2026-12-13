import { useQuery } from "@tanstack/react-query";
import { seoAuditoriaQuery } from "@/lib/queries";
import { FormularioAjustes } from "./rastreador-ajustes";
import { SeccionSeo } from "./seccion-seo";

/** Pestaña «Rastreador» de la configuración de la web: cuándo se rastrea, cuántas páginas y si se carga JavaScript. */
export function RastreadorConfiguracion({ siteId }: { siteId: string }) {
  const consulta = useQuery(seoAuditoriaQuery(siteId));
  return (
    <SeccionSeo
      consulta={consulta}
      cargando="Cargando la configuración del rastreador"
      error="No se ha podido cargar la configuración del rastreador"
      hijos={(datos) => (
        <section aria-labelledby="titulo-rastreador" className="flex flex-col gap-3">
          <h2 id="titulo-rastreador" className="text-base font-semibold">Rastreador de páginas</h2>
          <FormularioAjustes key={`${datos.ajustes.auditMode}-${datos.ajustes.auditMaxPages}-${datos.ajustes.auditJavascript}`} siteId={siteId} datos={datos} />
        </section>
      )}
    />
  );
}
