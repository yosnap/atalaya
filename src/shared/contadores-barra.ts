import { z } from "zod";

/** Entrada de la lectura de contadores de la barra: una sola web, siempre del espacio de la sesión. */
export const entradaContadoresBarra = z.object({ siteId: z.uuid() });

/** Gravedad máxima de lo que se cuenta; decide el color de la insignia. */
export type NivelContador = "critica" | "alta" | "media" | "baja" | "informativa";

export interface ContadorBarra {
  total: number;
  nivel: NivelContador;
}

/** Estados de una auditoría que aún no ha terminado. */
export const ESTADOS_RASTREO_VIVOS: readonly string[] = ["solicitada", "rastreando", "procesando"];

/** Pasado este tiempo un rastreo «vivo» se da por atascado: ni se muestra como en curso ni se sigue sondeando. */
export const RASTREO_MAX_VIVO_SEGUNDOS = 6 * 3600;

/** Último rastreo de la web con su estado; null cuando la web no tiene ninguno. */
export interface RastreoBarra {
  auditId: string;
  estado: string;
  /** Páginas rastreadas hasta ahora; solo se conoce al pasar a «procesando». */
  paginas: number;
  maximo: number;
  /** Segundos desde que se solicitó, calculados en servidor para no depender del reloj del navegador. */
  edadSegundos: number;
}

export interface ContadoresBarraUi {
  /** Por clave de entrada de la barra (`navegacion-web.ts`); una clave ausente no tiene insignia. */
  contadores: Record<string, ContadorBarra>;
  rastreo: RastreoBarra | null;
}

/** Clave de entrada de la barra y texto accesible de su insignia (singular y plural). */
export const ETIQUETA_CONTADOR: Record<string, { uno: string; otros: string }> = {
  "seo-problemas": { uno: "problema abierto", otros: "problemas abiertos" },
  alertas: { uno: "alerta sin ver", otros: "alertas sin ver" },
  uptime: { uno: "incidente abierto", otros: "incidentes abiertos" },
  etiquetas: { uno: "hallazgo de etiquetas abierto", otros: "hallazgos de etiquetas abiertos" },
};

export function textoContador(clave: string, total: number): string {
  const e = ETIQUETA_CONTADOR[clave];
  return `${total} ${e ? (total === 1 ? e.uno : e.otros) : "pendientes"}`;
}

/** Rastreo en curso de verdad: en un estado vivo y sin pasar del tope de edad. */
export function rastreoEnCurso(rastreo: RastreoBarra | null | undefined): rastreo is RastreoBarra {
  return !!rastreo && ESTADOS_RASTREO_VIVOS.includes(rastreo.estado) && rastreo.edadSegundos < RASTREO_MAX_VIVO_SEGUNDOS;
}

/** Cada cuánto se vuelve a leer mientras haya un rastreo vivo: 5 s al principio, con retroceso, y nunca pasado el tope. */
export function intervaloSondeoRastreo(rastreo: RastreoBarra | null | undefined): number | false {
  if (!rastreoEnCurso(rastreo)) return false;
  if (rastreo.edadSegundos < 120) return 5_000;
  if (rastreo.edadSegundos < 1_800) return 15_000;
  return 30_000;
}

export type FinRastreo = "terminada" | "fallida" | "cancelada_por_presupuesto";

/** El rastreo que se veía en curso ha acabado: solo hay transición si es la misma auditoría vista antes en curso. */
export function transicionRastreo(previo: RastreoBarra | null | undefined, nuevo: RastreoBarra | null | undefined): FinRastreo | null {
  if (!previo || !nuevo || previo.auditId !== nuevo.auditId || !rastreoEnCurso(previo)) return null;
  return nuevo.estado === "terminada" || nuevo.estado === "fallida" || nuevo.estado === "cancelada_por_presupuesto" ? nuevo.estado : null;
}
