import { Button as BaseButton } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Variantes del botón; también sirven para dar aspecto de botón a un enlace. */
export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md border font-semibold whitespace-nowrap transition-colors cursor-pointer select-none disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "border-texto bg-texto text-fondo hover:opacity-90 active:opacity-80",
        secondary: "border-linea-fuerte bg-panel text-texto hover:bg-hover active:bg-linea",
        ghost: "border-transparent bg-transparent text-texto hover:bg-hover active:bg-linea",
        // Acción destructiva: el color de error, nunca el del texto normal, para que no se pulse por error.
        peligro: "border-error bg-transparent text-error hover:bg-error/10 active:bg-error/20",
      },
      size: {
        default: "min-h-11 px-5 py-2",
        sm: "min-h-11 px-3 py-1 md:min-h-8",
        icon: "size-11 p-0",
      },
    },
    defaultVariants: { variant: "primary", size: "default" },
  },
);

type PropiedadesBoton = ComponentProps<typeof BaseButton> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...resto }: PropiedadesBoton) {
  return <BaseButton className={cn(buttonVariants({ variant, size }), className as string)} {...resto} />;
}
