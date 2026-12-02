import { Select as BaseSelect } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface OpcionSelect {
  value: string;
  label: string;
}

interface Propiedades {
  id?: string;
  value: string | null;
  onValueChange: (valor: string) => void;
  options: OpcionSelect[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  "aria-label"?: string;
}

/**
 * Desplegable de una sola opción (sustituye al `<select>` nativo). El cursor y el foco se corrigen aquí
 * una sola vez: el disparador y las opciones son `pointer`, y el foco visible lo da la regla global.
 */
export function Select({ id, value, onValueChange, options, placeholder = "Elegir", disabled, className, ...aria }: Propiedades) {
  return (
    <BaseSelect.Root
      items={options}
      value={value}
      disabled={disabled}
      onValueChange={(nuevo) => {
        if (typeof nuevo === "string") onValueChange(nuevo);
      }}
    >
      <BaseSelect.Trigger
        id={id}
        {...aria}
        className={cn(
          "inline-flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-campo bg-panel px-3.5 text-left text-texto hover:bg-hover data-[popup-open]:bg-hover data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 aria-[invalid=true]:border-2 aria-[invalid=true]:border-error",
          className,
        )}
      >
        <BaseSelect.Value placeholder={placeholder} className="truncate data-[placeholder]:text-tenue" />
        <BaseSelect.Icon className="shrink-0">
          <ChevronDown className="size-4" aria-hidden="true" />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal>
        <BaseSelect.Positioner sideOffset={4} alignItemWithTrigger={false} className="z-50 outline-none">
          <BaseSelect.Popup className="min-w-(--anchor-width) rounded-md border border-linea-fuerte bg-panel text-texto outline-none">
            <BaseSelect.List className="max-h-(--available-height) overflow-y-auto py-1">
              {options.map((opcion) => (
                <BaseSelect.Item
                  key={opcion.value}
                  value={opcion.value}
                  className="grid min-h-11 cursor-pointer grid-cols-[1rem_1fr] items-center gap-2 px-3 text-sm outline-none select-none data-[highlighted]:bg-hover data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50"
                >
                  <BaseSelect.ItemIndicator className="col-start-1">
                    <Check className="size-4" aria-hidden="true" />
                  </BaseSelect.ItemIndicator>
                  <BaseSelect.ItemText className="col-start-2">{opcion.label}</BaseSelect.ItemText>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
