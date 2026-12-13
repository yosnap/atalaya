import { Switch } from "@base-ui/react/switch";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

type Propiedades = Omit<ComponentProps<typeof Switch.Root>, "className"> & { className?: string };

/**
 * Interruptor (`role="switch"`) sobre Base UI. El objetivo táctil es de 44 px de alto aunque la pista sea más baja,
 * el cursor es `pointer` (o `not-allowed` si está deshabilitado) y el foco se ve siempre. Se etiqueta con `aria-label`
 * o con un `<label>` asociado.
 */
export function Interruptor({ className, ...resto }: Propiedades) {
  return (
    <Switch.Root
      className={cn(
        "relative inline-flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-texto data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
        className,
      )}
      {...resto}
    >
      <span aria-hidden="true" className="relative inline-flex h-6 w-11 items-center rounded-full border border-campo bg-hover transition-colors motion-reduce:transition-none [[data-checked]>&]:border-texto [[data-checked]>&]:bg-texto">
        <Switch.Thumb className="block size-4 translate-x-1 rounded-full bg-texto transition-transform motion-reduce:transition-none data-[checked]:translate-x-6 data-[checked]:bg-fondo" />
      </span>
    </Switch.Root>
  );
}
