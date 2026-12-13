import { Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger, SheetClose } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { PuntoGravedad, type NivelGravedad } from "./punto-gravedad";

export interface OpcionFiltro {
  value: string;
  etiqueta: string;
  cuenta?: number;
  /** El recuento es un mínimo y se muestra como «≥N». */
  cuentaMinima?: boolean;
  /** Sin cifra hasta que se abra la opción: se muestra un guion y el motivo a los lectores de pantalla. */
  sinCifra?: boolean;
  gravedad?: NivelGravedad;
}

export interface GrupoFiltro {
  clave: string;
  titulo: string;
  opciones: OpcionFiltro[];
  value: string;
  onValueChange: (valor: string) => void;
}

function Grupos({ grupos }: { grupos: GrupoFiltro[] }) {
  return (
    <div className="space-y-5">
      {grupos.map((grupo) => (
        <section key={grupo.clave} aria-labelledby={`filtro-${grupo.clave}`}>
          <h3 id={`filtro-${grupo.clave}`} className="dato-rotulo mb-1.5">
            {grupo.titulo}
          </h3>
          <ul className="space-y-0.5">
            {grupo.opciones.map((opcion) => {
              const activa = opcion.value === grupo.value;
              return (
                <li key={opcion.value}>
                  <button
                    type="button"
                    aria-pressed={activa}
                    onClick={() => grupo.onValueChange(opcion.value)}
                    className={cn(
                      "flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-sm px-2 text-left text-sm transition-colors md:min-h-8",
                      activa ? "bg-hover font-medium text-texto" : "text-tenue hover:bg-hover hover:text-texto",
                    )}
                  >
                    {opcion.gravedad ? <PuntoGravedad nivel={opcion.gravedad} /> : null}
                    <span className="flex-1">{opcion.etiqueta}</span>
                    {opcion.cuenta !== undefined ? <span className="tabular-nums">{opcion.cuentaMinima ? "≥" : ""}{opcion.cuenta}</span> : null}
                    {opcion.sinCifra ? (
                      <span>
                        <span aria-hidden="true">—</span>
                        <span className="sr-only">sin calcular hasta abrir la vista</span>
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Filtros agrupados con recuento. En pantallas anchas es una columna; en móvil se abre en un panel lateral. */
export function FiltroLateral({ grupos, titulo = "Filtros", className }: { grupos: GrupoFiltro[]; titulo?: string; className?: string }) {
  return (
    <>
      <nav aria-label={titulo} className={cn("hidden w-56 shrink-0 md:block", className)}>
        <Grupos grupos={grupos} />
      </nav>
      <div className="md:hidden">
        <Sheet>
          <SheetTrigger render={<Button variant="secondary" size="sm" />}>
            <Filter className="size-4" aria-hidden="true" />
            {titulo}
          </SheetTrigger>
          <SheetContent className="w-72 max-w-[85vw] overflow-y-auto border-r border-linea bg-panel p-4">
            <SheetTitle className="mb-4 text-base font-semibold">{titulo}</SheetTitle>
            <Grupos grupos={grupos} />
            <SheetClose render={<Button variant="secondary" size="sm" className="mt-4" />}>Cerrar</SheetClose>
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
