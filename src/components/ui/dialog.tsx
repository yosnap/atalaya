import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import type { ComponentProps, KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export const Dialog = BaseDialog.Root;
export const DialogTrigger = BaseDialog.Trigger;
export const DialogClose = BaseDialog.Close;

const TABULABLES = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Mantiene el foco dentro del diálogo: Tab y Mayús+Tab dan la vuelta entre el primer y el último control. */
function atraparTabulador(evento: KeyboardEvent<HTMLDivElement>): void {
  if (evento.key !== "Tab") return;
  const controles = [...evento.currentTarget.querySelectorAll<HTMLElement>(TABULABLES)];
  const primero = controles[0];
  const ultimo = controles[controles.length - 1];
  if (!primero || !ultimo) return;
  const activo = document.activeElement;
  if (evento.shiftKey && (activo === primero || activo === evento.currentTarget)) {
    evento.preventDefault();
    ultimo.focus();
  } else if (!evento.shiftKey && activo === ultimo) {
    evento.preventDefault();
    primero.focus();
  }
}

export function DialogContent({ className, children, ...resto }: ComponentProps<typeof BaseDialog.Popup>) {
  return (
    <BaseDialog.Portal>
      <BaseDialog.Backdrop className="fixed inset-0 z-40 bg-black/60 transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
      <BaseDialog.Popup
        className={cn(
          // z-50: por encima de cualquier barra fija de la página (la selección de problemas es sticky).
          "fixed top-1/2 left-1/2 z-50 w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-md border border-linea-fuerte bg-panel p-6 text-texto",
          className as string,
        )}
        onKeyDown={atraparTabulador}
        {...resto}
      >
        {children}
      </BaseDialog.Popup>
    </BaseDialog.Portal>
  );
}

export function DialogTitle({ className, ...resto }: ComponentProps<typeof BaseDialog.Title>) {
  return <BaseDialog.Title className={cn("text-lg font-semibold", className as string)} {...resto} />;
}

export function DialogDescription({ className, ...resto }: ComponentProps<typeof BaseDialog.Description>) {
  return <BaseDialog.Description className={cn("mt-2 text-tenue", className as string)} {...resto} />;
}

export function DialogFooter({ className, ...resto }: ComponentProps<"div">) {
  return <div className={cn("mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...resto} />;
}
