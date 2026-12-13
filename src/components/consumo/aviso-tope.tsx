import { AlertDialog, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { ValoracionEncendidoUi } from "@/shared/consumo-ui";
import type { CosteFormateado } from "@/shared/coste";

interface Propiedades {
  valoracion: ValoracionEncendidoUi | null;
  coste: (usd: number) => CosteFormateado;
  pendiente: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}

/** Aviso previo a encender una función que haría superar el tope del mes. Es un aviso: el corte duro está en el servidor. */
export function AvisoTope({ valoracion, coste, pendiente, onConfirmar, onCancelar }: Propiedades) {
  const proyectado = valoracion ? coste(valoracion.proyectadoUsd) : null;
  const tope = valoracion ? coste(valoracion.topeUsd) : null;
  return (
    <AlertDialog open={valoracion !== null} onOpenChange={(abierto) => (abierto ? null : onCancelar())}>
      <AlertDialogContent>
        <AlertDialogTitle>Esto supera el tope del mes</AlertDialogTitle>
        <AlertDialogDescription>
          {proyectado && tope
            ? `Con esto el gasto previsto del mes sería ${proyectado.usd} (≈ ${proyectado.eur}) y tu tope es ${tope.usd} (≈ ${tope.eur}). Si se alcanza el tope, las lecturas se detienen.`
            : ""}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="secondary" />}>Cancelar</AlertDialogClose>
          <Button variant="primary" disabled={pendiente} onClick={onConfirmar}>
            Encender igualmente
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
