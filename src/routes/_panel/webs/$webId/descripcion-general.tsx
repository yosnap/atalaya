import { createFileRoute, notFound, redirect, useNavigate } from "@tanstack/react-router";
import { DescripcionGeneral } from "@/components/panel/descripcion-general";
import { ResumenWeb } from "@/components/panel/resumen-web";
import { fichaQuery } from "@/lib/queries";
import { CONNECTION_SOURCES } from "@/shared/connection-sources";
import { z } from "zod";

const busqueda = z.object({ rastreo: z.uuid().optional().catch(undefined) });

export const Route = createFileRoute("/_panel/webs/$webId/descripcion-general")({
  validateSearch: (entrada: Record<string, unknown>): { fuente?: string; rastreo?: string } => ({
    fuente: typeof entrada.fuente === "string" && (CONNECTION_SOURCES as readonly string[]).includes(entrada.fuente) ? entrada.fuente : undefined,
    rastreo: busqueda.parse(entrada).rastreo,
  }),
  beforeLoad: async ({ context, params }) => {
    // La descripción general es de gestores: el colaborador se va a su primera pestaña concedida.
    const ficha = await context.queryClient.fetchQuery(fichaQuery(params.webId));
    if (ficha.puedeGestionar) return;
    const permisos = new Set(ficha.permisos ?? []);
    // Sin ningún permiso concedido no hay a dónde llevarle: llevarle a `/` volvería aquí en bucle.
    if (!["asesor", "informes", "historial"].some((p) => permisos.has(p))) throw notFound();
    const destino = permisos.has("asesor") ? "/webs/$webId/asesor" : permisos.has("informes") ? "/webs/$webId/informes" : "/webs/$webId/historial";
    throw redirect({ to: destino, params: { webId: params.webId } });
  },
  head: () => ({ meta: [{ title: "Descripción general · Atalaya" }] }),
  component: Pagina,
});

function Pagina() {
  const { webId } = Route.useParams();
  const { fuente, rastreo } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <DescripcionGeneral
      webId={webId}
      rastreo={rastreo}
      onRastreo={(id) => void navigate({ search: (prev) => ({ ...prev, rastreo: id }) })}
      pie={<ResumenWeb webId={webId} fuente={fuente} />}
    />
  );
}
