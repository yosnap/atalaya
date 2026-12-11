import { cn } from "@/lib/utils";

/** Entrada de la barra: 44 px de alto, activa con fondo y peso (nunca con franja lateral). */
export const ENLACE = cn(
  "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-barra-texto hover:bg-barra-hover hover:text-white",
  "aria-[current=page]:bg-barra-hover aria-[current=page]:font-medium aria-[current=page]:text-white",
);

/** Rótulo de grupo: pequeño, en mayúsculas y separado; organiza sin gritar. */
export const ROTULO = "px-2.5 pb-1 text-[0.6875rem] font-medium tracking-[0.08em] text-barra-tenue uppercase";

/** Entrada hija de un grupo: sin icono, con un punto gris y, si está activa, fondo claro (nunca franja de acento). */
export const ENLACE_HIJO = cn(
  "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2 text-barra-texto hover:bg-barra-hover hover:text-white",
  "aria-[current=page]:bg-barra-hover aria-[current=page]:font-medium aria-[current=page]:text-white",
);
