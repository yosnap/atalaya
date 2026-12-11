import { Link, type LinkProps } from "@tanstack/react-router";
import type { KeyboardEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface ElementoPestana {
  value: string;
  etiqueta: ReactNode;
  /** Identificador del panel que controla (aria-controls). */
  panelId?: string;
}

const BASE =
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-t-sm px-3 text-sm font-medium transition-colors";
const ACTIVA = "border-b-2 border-texto text-texto";
const INACTIVA = "border-b-2 border-transparent text-tenue hover:bg-hover hover:text-texto";

/** Mueve el foco entre pestañas con flechas, Inicio y Fin (patrón WAI-ARIA de pestañas). */
export function moverFocoPestanas(evento: KeyboardEvent<HTMLElement>): void {
  const teclas = ["ArrowRight", "ArrowLeft", "Home", "End"];
  if (!teclas.includes(evento.key)) return;
  // Con modificadores las flechas son del navegador (Alt+Izquierda = atrás): no se secuestran.
  if (evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
  const pestanas = Array.from(evento.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]:not([aria-disabled="true"])'));
  if (pestanas.length === 0) return;
  const actual = pestanas.indexOf(document.activeElement as HTMLElement);
  let destino: number;
  if (evento.key === "ArrowRight") destino = (actual + 1) % pestanas.length;
  else if (evento.key === "ArrowLeft") destino = (actual - 1 + pestanas.length) % pestanas.length;
  else if (evento.key === "Home") destino = 0;
  else destino = pestanas.length - 1;
  evento.preventDefault();
  pestanas[destino]?.focus();
  // En pestañas de botón, seguir el foco activa la pestaña, como pide el patrón de activación automática.
  if (pestanas[destino]?.tagName === "BUTTON") pestanas[destino]?.click();
}

interface PropiedadesTabs {
  /** Nombre accesible de la lista de pestañas. */
  etiqueta: string;
  value: string;
  onValueChange: (valor: string) => void;
  items: ElementoPestana[];
  className?: string;
  /** Prefijo de los ids de las pestañas, para enlazarlas con su panel (aria-labelledby). */
  idBase?: string;
}

/** Pestañas controladas desde fuera: el valor vive donde quiera el llamador (por ejemplo, en la URL). */
export function Tabs({ etiqueta, value, onValueChange, items, className, idBase = "pestana" }: PropiedadesTabs) {
  return (
    <div role="tablist" aria-label={etiqueta} onKeyDown={moverFocoPestanas} className={cn("flex gap-1 border-b border-linea", className)}>
      {items.map((item) => {
        const activa = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            id={`${idBase}-${item.value}`}
            aria-selected={activa}
            aria-controls={item.panelId}
            tabIndex={activa ? 0 : -1}
            onClick={() => onValueChange(item.value)}
            className={cn(BASE, activa ? ACTIVA : INACTIVA)}
          >
            {item.etiqueta}
          </button>
        );
      })}
    </div>
  );
}

export interface ElementoPestanaEnlace extends ElementoPestana {
  /** Destino tipado del enlace; la URL es la fuente de verdad de la pestaña activa. */
  enlace: Pick<LinkProps, "to" | "params" | "search">;
}

interface PropiedadesTabsEnlaces {
  etiqueta: string;
  value: string;
  items: ElementoPestanaEnlace[];
  className?: string;
}

/**
 * Variante con enlaces: cada pestaña es una dirección propia y funciona con atrás, adelante y favoritos. Las flechas
 * solo mueven el foco (no navegan; Enter sí) y se mantiene `role="tab"` para el patrón de pestañas.
 */
export function TabsEnlaces({ etiqueta, value, items, className }: PropiedadesTabsEnlaces) {
  return (
    <div role="tablist" aria-label={etiqueta} onKeyDown={moverFocoPestanas} className={cn("flex gap-1 border-b border-linea", className)}>
      {items.map((item) => {
        const activa = item.value === value;
        return (
          <Link
            key={item.value}
            {...item.enlace}
            role="tab"
            aria-selected={activa}
            aria-current={activa ? "page" : undefined}
            aria-controls={item.panelId}
            tabIndex={activa ? 0 : -1}
            className={cn(BASE, activa ? ACTIVA : INACTIVA)}
          >
            {item.etiqueta}
          </Link>
        );
      })}
    </div>
  );
}
