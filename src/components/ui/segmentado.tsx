import type { KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export interface OpcionSegmentada<T extends string> {
  value: T;
  etiqueta: string;
  /** Clase de fondo de un punto de color que acompaña al texto (el color nunca es la única señal). */
  indicador?: string;
}

interface Propiedades<T extends string> {
  /** Nombre accesible del grupo. */
  etiqueta: string;
  value: T;
  onValueChange: (valor: T) => void;
  opciones: ReadonlyArray<OpcionSegmentada<T>>;
  className?: string;
}

export function moverFoco(evento: KeyboardEvent<HTMLElement>) {
  const teclas = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"];
  if (!teclas.includes(evento.key)) return;
  // Con modificadores las flechas son del navegador (Alt+Izquierda = atrás): no se secuestran.
  if (evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
  const radios = Array.from(evento.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'));
  const actual = radios.indexOf(document.activeElement as HTMLElement);
  if (actual < 0) return;
  let destino: number;
  if (evento.key === "ArrowRight" || evento.key === "ArrowDown") destino = (actual + 1) % radios.length;
  else if (evento.key === "ArrowLeft" || evento.key === "ArrowUp") destino = (actual - 1 + radios.length) % radios.length;
  else if (evento.key === "Home") destino = 0;
  else destino = radios.length - 1;
  evento.preventDefault();
  radios[destino]?.focus();
  radios[destino]?.click();
}

/** Elección de una opción entre pocas (2 a 6) siempre visibles: sustituye al desplegable. */
export function Segmentado<T extends string>({ etiqueta, value, onValueChange, opciones, className }: Propiedades<T>) {
  // Si el valor no coincide con ninguna opción, la primera lleva el tab stop para que el grupo siga alcanzable.
  const hayActiva = opciones.some((o) => o.value === value);
  return (
    <div
      role="radiogroup"
      aria-label={etiqueta}
      onKeyDown={moverFoco}
      className={cn("inline-flex flex-wrap gap-1 rounded-md border border-linea bg-panel p-1", className)}
    >
      {opciones.map((opcion, indice) => {
        const activa = opcion.value === value;
        return (
          <button
            key={opcion.value}
            type="button"
            role="radio"
            aria-checked={activa}
            tabIndex={activa || (!hayActiva && indice === 0) ? 0 : -1}
            onClick={() => onValueChange(opcion.value)}
            className={cn(
              "inline-flex min-h-11 cursor-pointer items-center rounded-sm px-3 text-sm font-medium transition-colors md:min-h-8",
              activa ? "bg-hover text-texto shadow-[inset_0_0_0_1px_var(--linea-fuerte)]" : "text-tenue hover:bg-hover hover:text-texto",
            )}
          >
            {opcion.indicador ? <span aria-hidden="true" className={cn("mr-2 inline-block size-2 shrink-0 rounded-full", opcion.indicador)} /> : null}
            {opcion.etiqueta}
          </button>
        );
      })}
    </div>
  );
}
