import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { PantallaCodigo } from "@/components/informe-publico/pantalla-codigo";
import { VistaInforme } from "@/components/informe-publico/vista-informe";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PdfButton } from "@/components/informes/pdf-button";
import { descargarPdf, ErrorInformePublico, leerInforme, pedirPdf, salirDelInforme } from "@/lib/informe-publico-api";
import { reportPageHeaders } from "@/server/http/report-headers";

/** Página pública del informe (`/informe/<token>`): sin marca de Atalaya, sin buscadores y sin referer. */
export const Route = createFileRoute("/informe/$token/")({
  headers: () => reportPageHeaders({ production: process.env["NODE_ENV"] === "production" }),
  head: () => ({ meta: [{ title: "Informe" }, { name: "robots", content: "noindex, nofollow" }, { name: "referrer", content: "no-referrer" }] }),
  component: InformePublico,
});

function InformePublico() {
  const { token } = Route.useParams();
  const cliente = useQueryClient();
  const clave = ["informe-publico", token];
  const consulta = useQuery({ queryKey: clave, queryFn: () => leerInforme(token), retry: false, staleTime: 0, gcTime: 0 });
  const salir = useMutation({
    mutationFn: () => salirDelInforme(token),
    onSuccess: () => cliente.resetQueries({ queryKey: clave }),
  });

  if (consulta.isPending) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8" role="status">
        <span className="sr-only">Cargando el informe</span>
        <Skeleton className="h-40 w-full" />
      </main>
    );
  }
  if (consulta.isError) {
    const sinSesion = consulta.error instanceof ErrorInformePublico && consulta.error.status === 401;
    if (sinSesion) return <PantallaCodigo token={token} onEntrar={() => void cliente.resetQueries({ queryKey: clave })} />;
    return (
      <main className="mx-auto flex max-w-md flex-col gap-3 px-4 py-8">
        <InlineNotice nivel="error" title="No se ha podido abrir el informe">
          {consulta.error instanceof ErrorInformePublico ? consulta.error.message : "Inténtalo de nuevo en unos minutos."}
        </InlineNotice>
        <div>
          <Button type="button" variant="secondary" onClick={() => void consulta.refetch()}>
            Reintentar
          </Button>
        </div>
      </main>
    );
  }
  return <VistaInforme informe={consulta.data} saliendo={salir.isPending} onSalir={() => salir.mutate()} acciones={<PdfButton pedir={() => pedirPdf(token)} bajar={() => descargarPdf(token)} />} />;
}
