import { Link, type LinkProps } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface Propiedades {
  titulo: string;
  detalle?: string;
  /** A dónde lleva la flecha de la esquina: el resumen siempre se puede abrir. */
  abrir?: { to: LinkProps["to"]; params?: LinkProps["params"]; etiqueta: string };
  /** Contenido de la cabecera a la derecha de la flecha (botones, acciones). */
  accion?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Tarjeta del panel: la unidad del diseño. Cabecera con título y detalle, la acción a la derecha y, si
 * corresponde, la flecha que abre su pantalla completa. El cuerpo va sin relleno para que cada tarjeta
 * decida si lleva una tabla, una rejilla de datos o una lista.
 */
export function Tarjeta({ titulo, detalle, abrir, accion, children, className }: Propiedades) {
  return (
    <section className={cn("tarjeta flex flex-col", className)} aria-label={titulo}>
      <div className="tarjeta-cabecera">
        <div className="min-w-0">
          <h2 className="tarjeta-titulo">{titulo}</h2>
          {detalle ? <p className="tarjeta-detalle">{detalle}</p> : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {accion}
          {abrir ? (
            <Link to={abrir.to} params={abrir.params} aria-label={abrir.etiqueta} className="tarjeta-abrir">
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  );
}

interface DatoProps {
  rotulo: string;
  cifra: ReactNode;
  /** Texto bajo la cifra, del tipo «de 12 webs» o «2 con datos». */
  detalle?: string;
  /** Icono de la esquina superior derecha del dato. */
  icono?: ReactNode;
  /** Proporción 0-100 para la barra de debajo; sin valor, no hay barra. */
  proporcion?: number;
  /** Color de la barra y de la cifra cuando el dato reclama atención. */
  tono?: "normal" | "atencion" | "error" | "positivo";
  className?: string;
}

/**
 * Dato suelto: etiqueta pequeña, cifra grande y su proporción debajo. Se lee de un vistazo sin leer el
 * detalle, que es lo que hace escaneable una pantalla de resumen.
 */
export function Dato({ rotulo, cifra, detalle, icono, proporcion, tono = "normal", className }: DatoProps) {
  const color = tono === "atencion" ? "text-ambar-texto" : tono === "error" ? "text-error" : tono === "positivo" ? "text-positivo" : "text-texto";
  const barra = tono === "atencion" ? "bg-ambar" : tono === "error" ? "bg-error" : tono === "positivo" ? "bg-positivo" : "bg-foco";
  return (
    <div className={cn("flex flex-col gap-1.5 p-3.5", className)}>
      <div className="flex items-start justify-between gap-2">
        <span className="dato-rotulo">{rotulo}</span>
        {icono ? <span className="text-tenue" aria-hidden="true">{icono}</span> : null}
      </div>
      <span className={cn("dato-cifra", color)}>{cifra}</span>
      {detalle ? <span className="text-xs text-tenue">{detalle}</span> : null}
      {proporcion !== undefined ? (
        <div className="barra-dato mt-0.5" aria-hidden="true">
          <span className={barra} style={{ width: `${Math.max(0, Math.min(100, proporcion))}%` }} />
        </div>
      ) : null}
    </div>
  );
}
