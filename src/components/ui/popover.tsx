import { Popover as BasePopover } from "@base-ui/react/popover";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Popover = BasePopover.Root;
export const PopoverTrigger = BasePopover.Trigger;
export const PopoverClose = BasePopover.Close;

/** Panel flotante con borde completo y sin sombra; se cierra con Escape y devuelve el foco al disparador. */
export function PopoverContent({
  className,
  align = "start",
  sideOffset = 4,
  ...resto
}: ComponentProps<typeof BasePopover.Popup> & { align?: "start" | "center" | "end"; sideOffset?: number }) {
  return (
    <BasePopover.Portal>
      <BasePopover.Positioner align={align} sideOffset={sideOffset} className="z-40">
        <BasePopover.Popup
          className={cn("rounded-md border border-linea-fuerte bg-panel p-3 text-texto outline-none", className as string)}
          {...resto}
        />
      </BasePopover.Positioner>
    </BasePopover.Portal>
  );
}
