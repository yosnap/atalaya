import { useState } from "react";

/**
 * Logo de una web: el logo guardado de CRMDev (proyecto o cliente) si es una URL https válida, y una
 * inicial como último recurso (sin logo, o si la imagen no carga). La URL viene de dato externo, así que
 * solo se aceptan `https://` y la imagen se pide sin cabecera Referer. `decorativo` lo oculta a los lectores
 * de pantalla cuando el nombre ya está escrito al lado.
 */
export function LogoWeb({ logo, nombre, className, decorativo = false }: { logo: string | null; nombre: string; className?: string; decorativo?: boolean }) {
  const [fallo, setFallo] = useState(false);
  const esUrl = logo !== null && /^https:\/\//.test(logo);
  const letra = (nombre.trim().charAt(0) || "•").toUpperCase();
  const tamano = className ?? "size-7";
  if (esUrl && !fallo) {
    return (
      <img
        src={logo}
        alt={decorativo ? "" : `Logo de ${nombre}`}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFallo(true)}
        className={`${tamano} shrink-0 rounded border border-linea bg-panel object-contain`}
      />
    );
  }
  return (
    <span
      {...(decorativo ? { "aria-hidden": true } : { role: "img", "aria-label": `Logo de ${nombre}` })}
      className={`flex ${tamano} shrink-0 items-center justify-center rounded border border-linea bg-panel text-xs font-semibold text-tenue`}
    >
      {letra}
    </span>
  );
}
