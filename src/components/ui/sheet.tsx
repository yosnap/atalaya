import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Sheet = BaseDialog.Root;
export const SheetTrigger = BaseDialog.Trigger;
export const SheetClose = BaseDialog.Close;
export const SheetTitle = BaseDialog.Title;

interface PropiedadesSheet extends ComponentProps<typeof BaseDialog.Popup> {
  /** De qué lado entra el panel. El menú móvil usa la izquierda (por defecto); el detalle, la derecha. */
  lado?: "izquierda" | "derecha";
}

/**
 * Panel lateral modal: atrapa el foco, se cierra con Escape y devuelve el foco al disparador. El anclaje se
 * corrige aquí una sola vez (capa 2, punto 8): `lado` decide el borde y la animación, no cada uso.
 */
export function SheetContent({ className, children, lado = "izquierda", ...resto }: PropiedadesSheet) {
  return (
    <BaseDialog.Portal>
      <BaseDialog.Backdrop className="fixed inset-0 z-40 bg-black/60 transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
      <BaseDialog.Popup
        className={cn(
          "fixed inset-y-0 z-50 flex flex-col outline-none transition-transform duration-200 motion-reduce:transition-none",
          lado === "izquierda"
            ? "left-0 data-[ending-style]:-translate-x-full data-[starting-style]:-translate-x-full"
            : "right-0 data-[ending-style]:translate-x-full data-[starting-style]:translate-x-full",
          className as string,
        )}
        {...resto}
      >
        {children}
      </BaseDialog.Popup>
    </BaseDialog.Portal>
  );
}
