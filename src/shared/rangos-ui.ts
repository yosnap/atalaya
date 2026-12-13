import { z } from "zod";
import type { FilaRango } from "../server/seo/ranks-view";

/** Estado de vista del rastreador de rangos: va en la URL con textos en español. */
export const DISPOSITIVOS_RANGOS = ["escritorio", "movil"] as const;
export const ORDENES_RANGOS = ["palabra", "posicion", "cambio", "analizado"] as const;
export type OrdenRangos = (typeof ORDENES_RANGOS)[number];

export const busquedaRangosSchema = z.object({
  /** Sin valor en la URL se elige el dispositivo con más palabras activas (`dispositivoPorDefecto`). */
  dispositivo: z.enum(DISPOSITIVOS_RANGOS).optional().catch(undefined),
  q: z.string().max(100).optional().catch(undefined),
  orden: z.enum(ORDENES_RANGOS).catch("palabra").default("palabra"),
  sentido: z.enum(["asc", "desc"]).catch("asc").default("asc"),
  /** Slug de la palabra cuya evolución se muestra en la gráfica. */
  palabra: z.string().max(100).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).optional().catch(undefined),
});
export type BusquedaRangos = z.infer<typeof busquedaRangosSchema>;

export const MAX_SELECCION_RANGOS = 100;
export const entradaActivarDispositivo = z.object({ siteId: z.uuid(), keywordId: z.uuid() });
export const entradaQuitarSeleccion = z.object({ siteId: z.uuid(), keywordIds: z.array(z.uuid()).min(1, "Elige al menos una palabra clave").max(MAX_SELECCION_RANGOS) });

/** Cuánto lleva comprometido el mes y qué cabe, para enseñar el coste antes de activar el segundo dispositivo. */
export interface CompromisoRangosUi {
  comprometidoUsd: number;
  presupuestoUsd: number;
  /** Lecturas diarias hoy (palabras activas, una por palabra y dispositivo). */
  palabrasActivas: number;
  diasRestantes: number;
}

/** Dispositivo de la pestaña inicial: el que tiene más palabras activas; con empate o sin palabras, escritorio. */
export function dispositivoPorDefecto(filas: readonly { device: string }[]): (typeof DISPOSITIVOS_RANGOS)[number] {
  const movil = filas.filter((f) => f.device === "movil").length;
  const escritorio = filas.filter((f) => f.device === "escritorio").length;
  return movil > escritorio ? "movil" : "escritorio";
}

/** Filtra y ordena las filas de un dispositivo. Las posiciones nulas (fuera del top 20) van siempre al final. */
export function filtrarYOrdenarRangos(filas: readonly FilaRango[], opciones: { dispositivo: (typeof DISPOSITIVOS_RANGOS)[number]; q?: string; orden: OrdenRangos; sentido: "asc" | "desc" }): FilaRango[] {
  const q = opciones.q?.trim().toLowerCase() ?? "";
  const lista = filas.filter((f) => f.device === opciones.dispositivo && (q === "" || f.keyword.toLowerCase().includes(q)));
  const signo = opciones.sentido === "asc" ? 1 : -1;
  const numero = (f: FilaRango): number | null => (opciones.orden === "posicion" ? f.posicion : opciones.orden === "cambio" ? f.cambio.delta : null);
  return lista.sort((a, b) => {
    if (opciones.orden === "palabra") return signo * a.keyword.localeCompare(b.keyword, "es");
    if (opciones.orden === "analizado") {
      if (a.ultimoAnalizado === b.ultimoAnalizado) return a.keyword.localeCompare(b.keyword, "es");
      if (a.ultimoAnalizado === null) return 1;
      if (b.ultimoAnalizado === null) return -1;
      return signo * a.ultimoAnalizado.localeCompare(b.ultimoAnalizado);
    }
    const na = numero(a);
    const nb = numero(b);
    if (na === null && nb === null) return a.keyword.localeCompare(b.keyword, "es");
    if (na === null) return 1;
    if (nb === null) return -1;
    return na === nb ? a.keyword.localeCompare(b.keyword, "es") : signo * (na - nb);
  });
}
