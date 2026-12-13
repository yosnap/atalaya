import { Link, useParams } from "@tanstack/react-router";
import { CircleCheck, CircleDashed } from "lucide-react";
import { InlineNotice } from "@/components/inline-notice";
import type { Freshness } from "@/server/seo/freshness";
import { formatearDia } from "./formato";

export function ConsumoEnlace() {
  const { webId } = useParams({ strict: false });
  if (!webId) return <>Configuración, pestaña Consumo</>;
  return (
    <Link to="/webs/$webId/configuracion" params={{ webId }} search={{ pestana: "consumo" } as never} className="underline">
      Configuración, pestaña Consumo
    </Link>
  );
}

/**
 * Estado de frescura de un bloque de datos: al día, desfasado o con error de lectura. Siempre lleva texto e
 * icono, y nunca deja ver un valor viejo como si fuera actual.
 */
export function Frescura({ fuente, estado, requisito }: { fuente: string; estado: Freshness | null; requisito?: string }) {
  if (!estado) return null;
  // Sin el requisito para leerla no hay fuente: no es un dato viejo y no se avisa como si lo fuera.
  if (estado.estado === "sin_configurar") {
    return (
      <p className="flex items-center gap-2 text-tenue">
        <CircleDashed className="size-4 shrink-0" aria-hidden="true" />
        {fuente}: sin configurar. {requisito ?? "Falta el acceso para leer esta fuente."}
      </p>
    );
  }
  if (estado.estado === "apagada") {
    return (
      <p className="flex items-center gap-2 text-tenue">
        <CircleDashed className="size-4 shrink-0" aria-hidden="true" />
        {fuente}: apagada para esta web. Se enciende en{" "}
        <ConsumoEnlace />.
      </p>
    );
  }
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
