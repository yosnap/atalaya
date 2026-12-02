import type { ReactNode } from "react";

/** Una cifra con su rótulo; el rótulo va primero en el orden de lectura. */
export function Dato({ titulo, children, nota }: { titulo: string; children: ReactNode; nota?: string }) {
  return (
    <div className="rounded-md border border-linea bg-panel p-4">
      <dt className="text-tenue">{titulo}</dt>
      <dd className="mt-1 text-2xl leading-tight font-semibold">{children}</dd>
      {nota ? <dd className="mt-1 text-tenue">{nota}</dd> : null}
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
