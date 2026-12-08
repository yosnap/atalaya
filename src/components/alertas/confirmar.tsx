import { useState, type ReactNode } from "react";
import { AlertDialog, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

interface Propiedades {
  /** Texto del botón que abre la confirmación. */
  etiqueta: string;
  /** Nombre accesible del botón, si el texto visible no basta. */
  ariaLabel?: string;
  titulo: string;
  descripcion: string;
  accion: string;
  pendiente: boolean;
  onConfirmar: () => void;
  icono?: ReactNode;
  /** Acción destructiva: el botón que la abre y el de confirmar van en rojo. */
  peligro?: boolean;
  /** Clases extra para el botón que abre la confirmación (p. ej. para que parezca un ítem de menú). */
  claseBoton?: string;
}

/** Botón secundario con confirmación en un AlertDialog; nunca un diálogo nativo. */
export function Confirmar({ etiqueta, ariaLabel, titulo, descripcion, accion, pendiente, onConfirmar, icono, peligro = false, claseBoton }: Propiedades) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <Button variant={peligro ? "peligro" : "secondary"} size="sm" aria-label={ariaLabel} className={claseBoton} onClick={() => setAbierto(true)}>
        {icono}
        {etiqueta}
      </Button>
      <AlertDialog open={abierto} onOpenChange={setAbierto}>
        <AlertDialogContent>
          <AlertDialogTitle>{titulo}</AlertDialogTitle>
          <AlertDialogDescription>{descripcion}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="secondary" />}>Cancelar</AlertDialogClose>
            <Button variant={peligro ? "peligro" : "primary"} disabled={pendiente} onClick={() => { onConfirmar(); setAbierto(false); }}>{accion}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
