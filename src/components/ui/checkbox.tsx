import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox";
import { Check } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Checkbox({ className, ...resto }: ComponentProps<typeof BaseCheckbox.Root>) {
  return (
    <BaseCheckbox.Root
      className={cn(
        "flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm border border-campo bg-panel data-[checked]:border-texto data-[checked]:bg-texto data-[checked]:text-fondo data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
        className as string,
      )}
      {...resto}
    >
      <BaseCheckbox.Indicator className="flex">
        <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );
}
