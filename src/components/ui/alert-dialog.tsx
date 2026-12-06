import { AlertDialog as BaseAlertDialog } from "@base-ui/react/alert-dialog";
import type { ComponentProps, KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export const AlertDialog = BaseAlertDialog.Root;
export const AlertDialogClose = BaseAlertDialog.Close;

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

export function AlertDialogContent({ className, children, ...resto }: ComponentProps<typeof BaseAlertDialog.Popup>) {
  return (
    <BaseAlertDialog.Portal>
      <BaseAlertDialog.Backdrop className="fixed inset-0 z-[60] bg-black/60 transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
      <BaseAlertDialog.Popup
        className={cn(
          // Por encima del diálogo y del panel lateral: la confirmación se abre desde dentro de ambos.
          "fixed top-1/2 left-1/2 z-[70] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-md border border-linea-fuerte bg-panel p-6 text-texto",
          className as string,
        )}
        onKeyDown={atraparTabulador}
        {...resto}
      >
        {children}
      </BaseAlertDialog.Popup>
    </BaseAlertDialog.Portal>
  );
}

export function AlertDialogTitle({ className, ...resto }: ComponentProps<typeof BaseAlertDialog.Title>) {
  return <BaseAlertDialog.Title className={cn("text-lg font-semibold", className as string)} {...resto} />;
}

export function AlertDialogDescription({ className, ...resto }: ComponentProps<typeof BaseAlertDialog.Description>) {
  return <BaseAlertDialog.Description className={cn("mt-2 text-tenue", className as string)} {...resto} />;
}

export function AlertDialogFooter({ className, ...resto }: ComponentProps<"div">) {
  return <div className={cn("mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...resto} />;
}
