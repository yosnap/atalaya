import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Marcador de carga: bloque tenue sin animación llamativa. */
export function Skeleton({ className, ...resto }: ComponentProps<"div">) {
  return <div aria-hidden="true" className={cn("h-4 rounded-sm bg-linea motion-safe:animate-pulse", className)} {...resto} />;
}
