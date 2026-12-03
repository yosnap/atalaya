import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** Formulario para enlazar una fuente. Si ya está activa, queda tras «Cambiar» para poder elegir otro recurso sin desvincular antes. */
export function VinculoFuente({ activa, nombre, children }: { activa: boolean; nombre: string; children: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  if (!activa) return <>{children}</>;
  return (
    <div className="mt-3">
      <Button variant="secondary" size="sm" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
        {abierto ? "Cancelar el cambio" : "Cambiar"}
        <span className="sr-only"> {nombre}</span>
      </Button>
      {abierto ? children : null}
    </div>
  );
}
