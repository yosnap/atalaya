import { Combobox as BaseCombobox } from "@base-ui/react/combobox";
import { Check, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface OpcionCombobox {
  value: string;
  label: string;
  /** Icono o logo decorativo delante de la opción (y del campo cuando está seleccionada). */
  icono?: ReactNode;
}

interface Propiedades {
  id?: string;
  value: string | null;
  onValueChange: (valor: string | null) => void;
  options: OpcionCombobox[];
  placeholder?: string;
  /** Texto del estado sin coincidencias. */
  emptyText?: string;
  /** Nombre accesible de la lista de opciones. */
  listLabel?: string;
  disabled?: boolean;
  className?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  "aria-label"?: string;
}

/**
 * Desplegable con búsqueda para listas largas (propiedades, contenedores, sitios). Se escribe para filtrar
 * y se elige con teclado o ratón; el cursor `pointer` y el foco visible se fijan aquí una sola vez.
 */
export function Combobox({
  id,
  value,
  onValueChange,
  options,
  placeholder = "Buscar",
  emptyText = "Sin coincidencias.",
  listLabel,
  disabled,
  className,
  ...aria
}: Propiedades) {
  const seleccionada = options.find((o) => o.value === value) ?? null;
  return (
    <BaseCombobox.Root
      items={options}
      // Sin resaltado inicial, Intro tras filtrar elegiría la opción ya seleccionada y no la filtrada.
      autoHighlight
      isItemEqualToValue={(a, b) => a.value === b.value}
      value={seleccionada}
      disabled={disabled}
      onValueChange={(item) => onValueChange(item?.value ?? null)}
    >
      <BaseCombobox.InputGroup
        className={cn(
          "flex h-11 w-full items-center rounded-md border border-campo bg-panel has-[[aria-invalid=true]]:border-2 has-[[aria-invalid=true]]:border-error has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-foco",
          className,
        )}
      >
        {seleccionada?.icono ? <span className="ml-3 flex shrink-0 items-center">{seleccionada.icono}</span> : null}
        <BaseCombobox.Input
          id={id}
          placeholder={placeholder}
          disabled={disabled}
          {...aria}
          className={cn("h-full min-w-0 flex-1 rounded-md bg-transparent text-texto outline-none placeholder:text-tenue disabled:cursor-not-allowed", seleccionada?.icono ? "px-2.5" : "px-3.5")}
        />
        <BaseCombobox.Trigger
          aria-label="Abrir lista"
          className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-texto hover:bg-hover disabled:cursor-not-allowed"
        >
          <ChevronDown className="size-4" aria-hidden="true" />
        </BaseCombobox.Trigger>
      </BaseCombobox.InputGroup>
      <BaseCombobox.Portal>
        <BaseCombobox.Positioner sideOffset={4} className="z-50 outline-none">
          <BaseCombobox.Popup className="max-h-[min(var(--available-height),20rem)] w-(--anchor-width) max-w-(--available-width) overflow-y-auto overscroll-contain rounded-md border border-linea-fuerte bg-panel py-1 text-texto outline-none">
            <BaseCombobox.Empty className="px-3 py-3 text-tenue empty:hidden">{emptyText}</BaseCombobox.Empty>
            <BaseCombobox.List aria-label={listLabel}>
              {(opcion: OpcionCombobox) => (
                <BaseCombobox.Item
                  key={opcion.value}
                  value={opcion}
                  className="grid min-h-11 cursor-pointer grid-cols-[1rem_1fr] items-center gap-2 px-3 text-sm outline-none select-none data-[highlighted]:bg-hover"
                >
                  <BaseCombobox.ItemIndicator className="col-start-1">
                    <Check className="size-4" aria-hidden="true" />
                  </BaseCombobox.ItemIndicator>
                  <span className="col-start-2 flex min-w-0 items-center gap-2">
                    {opcion.icono}
                    <span className="truncate">{opcion.label}</span>
                  </span>
                </BaseCombobox.Item>
              )}
            </BaseCombobox.List>
          </BaseCombobox.Popup>
        </BaseCombobox.Positioner>
      </BaseCombobox.Portal>
    </BaseCombobox.Root>
  );
}
