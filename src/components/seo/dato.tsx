import type { ReactNode } from "react";

/** Una cifra con su rótulo; el rótulo va primero en el orden de lectura. */
export function Dato({ titulo, children, nota }: { titulo: string; children: ReactNode; nota?: string }) {
  // Mismo lenguaje que el `Dato` del panel: rótulo pequeño en mayúsculas, cifra grande y su nota.
  return (
    <div className="tarjeta flex flex-col gap-1.5 p-3.5">
      <dt className="dato-rotulo">{titulo}</dt>
      <dd className="dato-cifra">{children}</dd>
      {nota ? <dd className="text-xs text-tenue">{nota}</dd> : null}
    </div>
  );
}

export function EstadoVacio({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-linea-fuerte p-6">
      <p className="font-semibold">{titulo}</p>
      <div className="mt-1 text-tenue">{children}</div>
    </div>
  );
}
