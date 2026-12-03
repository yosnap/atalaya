import { useMutation } from "@tanstack/react-query";
import { FileDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { PdfEstadoUi } from "@/shared/informes-ui";

const SONDEO_MS = 2000;
const INTENTOS = 45;

interface Propiedades {
  /** Pide el PDF o consulta su estado (idempotente). */
  pedir: () => Promise<PdfEstadoUi>;
  /** Devuelve los bytes del PDF listo. */
  bajar: () => Promise<Blob>;
  etiqueta?: string;
}

const esperar = (ms: number) => new Promise<void>((resolver) => setTimeout(resolver, ms));

/** Descarga un archivo desde un `Blob` sin salir de la página. */
function guardar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL(url);
}

/** Botón de descarga del PDF: lo pide, sondea cada 2 s mientras lo genera el trabajador y lo descarga al estar listo. */
export function PdfButton({ pedir, bajar, etiqueta = "Descargar PDF" }: Propiedades) {
  const descarga = useMutation({
    mutationFn: async () => {
      for (let i = 0; i < INTENTOS; i += 1) {
        const estado = await pedir();
        if (estado.estado === "listo") return bajar();
        if (estado.estado === "fallido") throw new Error("fallido");
        await esperar(SONDEO_MS);
      }
      throw new Error("tiempo");
    },
    onSuccess: (blob) => guardar(blob, "informe.pdf"),
    onError: (e) => toast.error(e instanceof Error && e.message === "tiempo" ? "El PDF está tardando más de lo normal. Inténtalo de nuevo en un momento." : "No hemos podido generar el PDF. Inténtalo de nuevo."),
  });
  return (
    <Button type="button" variant="secondary" disabled={descarga.isPending} onClick={() => descarga.mutate()} className="cursor-pointer">
      {descarga.isPending ? <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" /> : <FileDown aria-hidden className="size-4" />}
      <span>{descarga.isPending ? "Preparando el PDF..." : etiqueta}</span>
      {descarga.isPending ? <span role="status" className="sr-only">Generando el PDF</span> : null}
    </Button>
  );
}
