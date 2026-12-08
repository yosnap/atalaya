import { CircleHelp } from "lucide-react";
import type { ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Enlace a la consola de Google: se abre en otra pestaña sin filtrar el referencia de la ventana. */
function EnlaceExterno({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="underline underline-offset-4">
      {children}
    </a>
  );
}

/**
 * Pasos para obtener la clave de las APIs públicas de Google. Vive en la propia pantalla de Integraciones:
 * sin ellos, «pega la clave» no es accionable y la gente se queda sin Core Web Vitals.
 */
export function PasosClaveGoogle() {
  return (
    <>
      <h3 id="titulo-pasos-google" className="font-semibold">Cómo obtener la clave</h3>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-tenue">
        <li>
          Crea un proyecto en <EnlaceExterno href="https://console.cloud.google.com/projectcreate">Google Cloud Console</EnlaceExterno>,
          o reutiliza uno existente.
        </li>
        <li>
          Habilita en ese proyecto las dos APIs gratuitas que usa Atalaya:{" "}
          <EnlaceExterno href="https://console.cloud.google.com/apis/library/chrome-uxreport.googleapis.com">Chrome UX Report API</EnlaceExterno>{" "}
          (datos de campo de Core Web Vitals) y{" "}
          <EnlaceExterno href="https://console.cloud.google.com/apis/library/pagespeedonline.googleapis.com">PageSpeed Insights API</EnlaceExterno>{" "}
          (medidas de laboratorio).
        </li>
        <li>
          En <EnlaceExterno href="https://console.cloud.google.com/apis/credentials">Credenciales</EnlaceExterno>, elige «Crear credenciales» →
          «Clave de API».
        </li>
        <li>Recomendable: edita la clave recién creada y restríngela a esas dos APIs en «Restricciones de clave».</li>
        <li>Copia la clave (empieza por «AIza») y pégala en el formulario de abajo.</li>
      </ol>
      <p className="text-sm text-tenue">Los enlaces se abren en otra pestaña. La clave no caduca; si la rotas en Google Cloud, vuelve a pegar aquí.</p>
    </>
  );
}

/**
 * Ayuda a demanda: el disparador abre un popover con los pasos. Es clic y no hover a propósito — los pasos llevan
 * enlaces a la consola de Google y un popover de hover se cerraría al mover el ratón hacia ellos.
 */
export function AyudaClaveGoogle() {
  return (
    <Popover>
      <PopoverTrigger className="-mx-2 inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 self-start rounded-md px-2 text-sm text-tenue hover:bg-hover hover:text-texto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foco">
        <CircleHelp className="size-4 shrink-0" aria-hidden="true" />
        ¿Cómo obtengo la clave?
      </PopoverTrigger>
      <PopoverContent aria-labelledby="titulo-pasos-google" className="flex w-72 flex-col gap-2 sm:w-96">
        <PasosClaveGoogle />
      </PopoverContent>
    </Popover>
  );
}