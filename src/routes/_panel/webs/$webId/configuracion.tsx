import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { UptimeConfiguracion } from "@/components/disponibilidad/uptime-configuracion";
import { ConsumoPantalla } from "@/components/consumo/consumo-pantalla";
import { SeccionSeo } from "@/components/seo/seccion-seo";
import { uptimeQuery } from "@/lib/queries";
import { RANGO_UPTIME_DEFECTO } from "@/shared/disponibilidad";

const busqueda = z.object({ pestana: z.enum(["uptime", "consumo"]).catch("uptime").default("uptime") });

export const Route = createFileRoute("/_panel/webs/$webId/configuracion")({
  validateSearch: (entrada: Record<string, unknown>) => busqueda.parse(entrada),
  head: () => ({ meta: [{ title: "Configuración de la web · Atalaya" }] }),
  component: Pantalla,
});

function Pantalla() {
  const { pestana } = Route.useSearch();
  const { webId } = Route.useParams();
  return pestana === "consumo" ? <ConsumoPantalla siteId={webId} /> : <Uptime webId={webId} />;
}

function Uptime({ webId }: { webId: string }) {
  const consulta = useQuery(uptimeQuery(webId, RANGO_UPTIME_DEFECTO));
  return (
    <SeccionSeo consulta={consulta} cargando="Cargando la configuración" error="No se ha podido cargar la configuración" hijos={(datos) => <UptimeConfiguracion key={datos.intervaloMinutos} siteId={webId} datos={datos} />} />
  );
}
