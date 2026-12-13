import { cn } from "@/lib/utils";

export type NivelGravedad = "critica" | "alta" | "media" | "baja" | "informativa" | "positivo";

export const ETIQUETA_NIVEL: Record<NivelGravedad, string> = {
  critica: "Crítico",
  alta: "Alto",
  media: "Medio",
  baja: "Bajo",
  informativa: "Informativo",
  positivo: "Positivo",
};

const COLOR: Record<NivelGravedad, string> = {
  critica: "bg-gravedad-critica",
  alta: "bg-gravedad-alta",
  media: "bg-gravedad-media",
  baja: "bg-gravedad-baja",
  informativa: "bg-gravedad-informativa",
  positivo: "bg-positivo",
};

/** Punto de color con su texto accesible: el color nunca es la única señal. */
export function PuntoGravedad({ nivel, mostrarTexto = false, className }: { nivel: NivelGravedad; mostrarTexto?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span aria-hidden="true" className={cn("inline-block size-2 shrink-0 rounded-full", COLOR[nivel])} />
      {mostrarTexto ? <span>{ETIQUETA_NIVEL[nivel]}</span> : <span className="sr-only">{ETIQUETA_NIVEL[nivel]}</span>}
    </span>
  );
}
