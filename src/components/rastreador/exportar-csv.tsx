import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Descarga el CSV del filtro y la búsqueda actuales; es un enlace a una ruta de solo lectura (sin gasto). */
export function ExportarCsv({ siteId, filtro, q, orden, sentido, pantalla = "paginas", rastreo }: { rastreo?: string; siteId: string; filtro: string; q: string; orden: string; sentido: string; pantalla?: "paginas" | "enlaces" | "imagenes" }) {
  const parametros = new URLSearchParams({ siteId, filtro, orden, sentido, pantalla });
  if (q !== "") parametros.set("q", q);
  if (rastreo) parametros.set("rastreo", rastreo);
  return (
    <Button variant="secondary" size="sm" render={<a href={`/api/exportar-rastreador?${parametros.toString()}`} download />}>
      <Download className="size-4" aria-hidden="true" />
      Exportar CSV
    </Button>
  );
}
