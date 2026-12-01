import { ChevronLeft, ChevronRight } from "lucide-react";
import { DayPicker, type DayPickerProps } from "react-day-picker";
import { es } from "react-day-picker/locale";
import { cn } from "@/lib/utils";

const CELDA = "size-11 md:size-9";

/** Calendario en español, con la semana empezando en lunes y el estilo del proyecto. */
export function Calendar({ className, classNames, ...resto }: DayPickerProps) {
  return (
    <DayPicker
      locale={es}
      weekStartsOn={1}
      showOutsideDays
      className={cn("p-0", className)}
      classNames={{
        months: "relative flex flex-col",
        month_caption: "flex h-11 items-center justify-center md:h-9",
        caption_label: "font-semibold capitalize",
        nav: "absolute inset-x-0 top-0 flex items-center justify-between",
        button_previous:
          "inline-flex size-11 cursor-pointer items-center justify-center rounded-md hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40 md:size-9",
        button_next:
          "inline-flex size-11 cursor-pointer items-center justify-center rounded-md hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40 md:size-9",
        chevron: "size-4",
        month_grid: "mt-2 border-collapse",
        weekday: "size-11 text-xs font-medium text-tenue uppercase md:size-9",
        day: "p-0 text-center",
        day_button: cn(
          CELDA,
          "inline-flex cursor-pointer items-center justify-center rounded-md border border-transparent font-mono text-sm hover:bg-hover disabled:cursor-not-allowed",
        ),
        selected: "[&>button]:border-texto [&>button]:bg-texto [&>button]:text-fondo [&>button:hover]:bg-texto",
        today: "[&>button]:border-linea-fuerte",
        outside: "[&>button]:text-tenue",
        disabled: "[&>button]:cursor-not-allowed [&>button]:text-tenue [&>button]:opacity-50 [&>button]:hover:bg-transparent",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation }) =>
          orientation === "left" ? <ChevronLeft className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />,
      }}
      {...resto}
    />
  );
}
