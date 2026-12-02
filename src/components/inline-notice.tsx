import { AlertTriangle, CircleCheck, Info } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const NIVELES = {
  error: { icono: AlertTriangle, clases: "border-error text-error", cuerpo: "text-texto", rol: "alert" as const },
  aviso: { icono: AlertTriangle, clases: "border-ambar bg-ambar-fondo text-ambar-texto", cuerpo: "text-ambar-texto", rol: "status" as const },
  info: { icono: Info, clases: "border-linea-fuerte text-texto", cuerpo: "text-texto", rol: "status" as const },
  ok: { icono: CircleCheck, clases: "border-linea-fuerte text-texto", cuerpo: "text-texto", rol: "status" as const },
};

interface Propiedades {
  nivel?: keyof typeof NIVELES;
  title?: string;
  children: ReactNode;
  className?: string;
}

/** Aviso en el flujo de la página. El nivel se distingue por el icono, el color del texto y el borde completo. */
export function InlineNotice({ nivel = "info", title, children, className }: Propiedades) {
  const { icono: Icono, clases, cuerpo, rol } = NIVELES[nivel];
  return (
    <div role={rol} className={cn("flex gap-3 rounded-md border bg-panel px-4 py-3", clases, className)}>
      <Icono className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className={cn(title ? "mt-1" : "", cuerpo)}>{children}</div>
      </div>
    </div>
  );
}
