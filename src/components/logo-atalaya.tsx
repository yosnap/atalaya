import { cn } from "@/lib/utils";

interface Propiedades {
  className?: string;
  /**
   * Para fondos oscuros fijos (la barra lateral es azul noche en los dos temas):
   * el faro usa el violeta aclarado #a78bfa en lugar del acento del tema.
   */
  sobreOscuro?: boolean;
  /** Tamaño del isotipo: el de la barra lateral es mayor que el de la cabecera móvil. */
  tamano?: "normal" | "grande";
}

/**
 * Logo de Atalaya (dirección A · Torre, D1 de la fase 11): isotipo + la palabra «atalaya».
 * La fuente única es `brand/atalaya-logo.svg`; no redibujar la marca en otro sitio.
 * El faro es el único elemento cromado y su color existe solo dentro del logo y el
 * favicon (R9): acento #6d3fc0 en superficies claras y #a78bfa en el tema oscuro y
 * sobre la barra lateral. El isotipo es decorativo (`aria-hidden`); el texto accesible
 * es la palabra.
 */
export function LogoAtalaya({ className, sobreOscuro = false, tamano = "normal" }: Propiedades) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg viewBox="0 0 32 32" className={cn("shrink-0", tamano === "grande" ? "size-8" : "size-6")} aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M 6.8 26 L 14.4 11.2 M 25.2 26 L 17.6 11.2" />
          <path d="M 14.4 11.2 Q 16 12.6 17.6 11.2" />
          <path d="M 10.65 18.5 L 21.35 18.5" />
        </g>
        <circle cx="16" cy="7.2" r="2.2" fill={sobreOscuro ? "#a78bfa" : "var(--faro)"} />
      </svg>
      <span>atalaya</span>
    </span>
  );
}