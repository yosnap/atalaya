import type { NivelContador } from "@/shared/contadores-barra";
import { cn } from "@/lib/utils";

/** Clases estáticas por nivel (Tailwind no genera clases dinámicas): fondo tenue, borde completo y texto del mismo color. */
const CLASE_NIVEL: Record<NivelContador, string> = {
  critica: "border-gravedad-critica bg-gravedad-critica-fondo text-gravedad-critica",
  alta: "border-gravedad-alta bg-gravedad-alta-fondo text-gravedad-alta",
  media: "border-gravedad-media bg-gravedad-media-fondo text-gravedad-media",
  baja: "border-gravedad-baja bg-gravedad-baja-fondo text-gravedad-baja",
  informativa: "border-info bg-info-fondo text-info",
};

/** Número pendiente junto a una entrada de la barra. El color sigue la gravedad máxima; el texto accesible dice qué se cuenta. */
export function InsigniaContador({ total, nivel, texto }: { total: number; nivel: NivelContador; texto: string }) {
  const visible = total > 99 ? "99+" : String(total);
  return (
    <span
      data-contador
      className={cn("ml-auto inline-flex min-w-6 shrink-0 items-center justify-center rounded-full border px-1.5 text-xs font-semibold tabular-nums", CLASE_NIVEL[nivel])}
    >
      <span aria-hidden="true">{visible}</span>
      <span className="sr-only">{texto}</span>
    </span>
  );
}
