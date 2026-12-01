import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface Propiedades {
  id: string;
  /** Fecha en formato AAAA-MM-DD, o cadena vacía si no hay ninguna. */
  value: string;
  onChange: (valor: string) => void;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  /** Primer día elegible; por defecto, mañana. */
  desde?: Date;
}

function deCadena(valor: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
}

function aCadena(fecha: Date): string {
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

function mostrar(fecha: Date): string {
  return new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "2-digit", year: "numeric" }).format(fecha);
}

/** Selector de fecha con calendario desplegable: dd/mm/aaaa, semana desde el lunes y sin días pasados. */
export function DatePicker({ id, value, onChange, desde, ...aria }: Propiedades) {
  const [abierto, setAbierto] = useState(false);
  const seleccionada = deCadena(value);
  const primerDia = desde ?? new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + 1);
  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger
        id={id}
        {...aria}
        className={cn(
          "inline-flex h-11 w-full max-w-60 cursor-pointer items-center justify-between gap-2 rounded-md border border-campo bg-panel px-3.5 text-left aria-[invalid=true]:border-2 aria-[invalid=true]:border-error",
          seleccionada ? "font-mono text-texto" : "text-tenue",
        )}
      >
        <span>{seleccionada ? mostrar(seleccionada) : "dd/mm/aaaa"}</span>
        <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent aria-label="Elegir fecha de caducidad">
        <Calendar
          mode="single"
          required={false}
          selected={seleccionada}
          defaultMonth={seleccionada ?? primerDia}
          disabled={{ before: primerDia }}
          onSelect={(fecha) => {
            onChange(fecha ? aCadena(fecha) : "");
            setAbierto(false);
          }}
        />
        <div className="mt-2 flex justify-end border-t border-linea pt-2">
          <PopoverClose
            render={<Button variant="ghost" size="sm" />}
            disabled={!seleccionada}
            onClick={() => onChange("")}
          >
            Sin caducidad
          </PopoverClose>
        </div>
      </PopoverContent>
    </Popover>
  );
}
