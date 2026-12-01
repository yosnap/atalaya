import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Une clases de Tailwind resolviendo los conflictos. */
export function cn(...entradas: ClassValue[]): string {
  return twMerge(clsx(entradas));
}
