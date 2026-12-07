"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface Propiedades extends Omit<ComponentProps<typeof Input>, "type"> {
  /** Contenido extra a la derecha del botón (por ejemplo, un enlace de ayuda). */
  extra?: ReactNode;
}

/**
 * Campo de contraseña con botón para ver lo escrito. Se define una sola vez para que ninguna pantalla se quede
 * sin él: el botón es un control real (no un icono suelto), de 44 px, con nombre accesible que cambia con el
 * estado y `aria-pressed`, y el campo conserva su `autoComplete` y su etiqueta del formulario.
 */
export function CampoContrasena({ className, extra, id, ...resto }: Propiedades) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <div className="relative flex-1">
        <Input
          {...resto}
          id={id}
          type={visible ? "text" : "password"}
          // El texto visible no se autocompleta ni se corrige solo: puede ser una contraseña con símbolos.
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className={cn("pr-12", className as string)}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-pressed={visible}
          aria-label={visible ? "Ocultar la contraseña" : "Mostrar la contraseña"}
          aria-controls={id}
          className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-md text-tenue hover:bg-hover hover:text-texto focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-foco"
        >
          {visible ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
        </button>
      </div>
      {extra}
    </div>
  );
}
