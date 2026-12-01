import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface Propiedades {
  /** Identificador del control; enlaza la etiqueta, la ayuda y el error. */
  id: string;
  label: string;
  hint?: string;
  errors?: string[];
  children: (accesibilidad: { id: string; "aria-describedby": string | undefined; "aria-invalid": boolean }) => ReactNode;
  className?: string;
}

/** Campo con etiqueta asociada, ayuda y mensajes de error junto al control. */
export function FormField({ id, label, hint, errors, children, className }: Propiedades) {
  const idAyuda = hint ? `${id}-ayuda` : undefined;
  const idError = errors && errors.length > 0 ? `${id}-error` : undefined;
  const describedBy = [idAyuda, idError].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": idError !== undefined })}
      {hint ? (
        <p id={idAyuda} className="text-tenue">
          {hint}
        </p>
      ) : null}
      {idError ? (
        <p id={idError} role="alert" className="font-medium text-error">
          {errors?.join(" ")}
        </p>
      ) : null}
    </div>
  );
}
