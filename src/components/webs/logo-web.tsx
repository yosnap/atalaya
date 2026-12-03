import { useState } from "react";

/**
 * Logo de una web en el listado: el logo guardado de CRMDev (proyecto o cliente) si es una URL válida,
 * y una inicial como último recurso (sin logo, o si la imagen no carga).
 */
export function LogoWeb({ logo, nombre }: { logo: string | null; nombre: string }) {
  const [fallo, setFallo] = useState(false);
  const esUrl = logo !== null && /^https?:\/\//.test(logo);
  const letra = (nombre.trim().charAt(0) || "•").toUpperCase();
  if (esUrl && !fallo) {
    return (
      <img
        src={logo}
        alt={`Logo de ${nombre}`}
        loading="lazy"
        onError={() => setFallo(true)}
        className="size-7 shrink-0 rounded border border-linea bg-panel object-contain"
      />
    );
  }
  return (
    <span
      aria-label={`Logo de ${nombre}`}
      className="flex size-7 shrink-0 items-center justify-center rounded border border-linea bg-panel text-xs font-semibold text-tenue"
    >
      {letra}
    </span>
  );
}
