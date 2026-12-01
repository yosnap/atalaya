import { Input as BaseInput } from "@base-ui/react/input";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...resto }: ComponentProps<typeof BaseInput>) {
  return (
    <BaseInput
      className={cn(
        "h-11 w-full rounded-md border border-campo bg-panel px-3.5 text-texto placeholder:text-tenue disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-error aria-[invalid=true]:border-2",
        className as string,
      )}
      {...resto}
    />
  );
}
