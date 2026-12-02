import { CircleCheck } from "lucide-react";
import { InlineNotice } from "@/components/inline-notice";
import type { Freshness } from "@/server/seo/freshness";
import { formatearDia } from "./formato";

/**
 * Estado de frescura de un bloque de datos: al día, desfasado o con error de lectura. Siempre lleva texto e
 * icono, y nunca deja ver un valor viejo como si fuera actual.
 */
export function Frescura({ fuente, estado }: { fuente: string; estado: Freshness | null }) {
  if (!estado) return null;
  const ultimo = estado.ultimoDia ? `El último dato es del ${formatearDia(estado.ultimoDia)}.` : "Todavía no hay ningún dato.";
  if (estado.estado === "al_dia") {
    return (
      <p className="flex items-center gap-2 text-tenue">
        <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
        {fuente} al día. {ultimo}
      </p>
    );
  }
  if (estado.estado === "error") {
    return (
      <InlineNotice nivel="error" title={`${fuente}: la última lectura ha fallado`}>
        {ultimo} Código del error: {estado.ultimoError ?? "desconocido"}. Los datos mostrados pueden no ser actuales.
      </InlineNotice>
    );
  }
  return (
    <InlineNotice nivel="aviso" title={`${fuente}: datos desfasados`}>
      {ultimo} Los datos mostrados pueden no ser actuales.
    </InlineNotice>
  );
}
