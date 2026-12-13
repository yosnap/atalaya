import { z } from "zod";

export const ESTADOS_INDEXACION = ["todas", "indexada", "no-indexada", "pendiente", "sin-inspeccionar"] as const;
export type FiltroIndexacion = (typeof ESTADOS_INDEXACION)[number];
export type EstadoUrlIndexacion = "indexada" | "no-indexada" | "pendiente" | "sin-inspeccionar";

/** Estado de vista de la pantalla de indexación: va en la URL con textos en español. */
export const busquedaIndexacionSchema = z.object({
  estado: z.enum(ESTADOS_INDEXACION).catch("todas").default("todas"),
  q: z.string().max(200).optional().catch(undefined),
});
export type BusquedaIndexacion = z.infer<typeof busquedaIndexacionSchema>;

/** Tope de URLs pedidas y aún sin inspeccionar por web: el trabajador las atiende dentro de la cuota diaria. */
export const INSPECCIONES_PENDIENTES_MAX = 50;
export const entradaInspeccionarUrl = z.object({
  siteId: z.uuid(),
  url: z.string().trim().min(1, "Indica la URL").max(2048, "La URL es demasiado larga").refine((u) => /^https?:\/\//i.test(u), "La URL debe empezar por http:// o https://"),
});

export interface FilaIndexacionUi {
  url: string;
  estado: EstadoUrlIndexacion;
  /** Texto de cobertura que devuelve Google: dato externo, nunca una instrucción. */
  cobertura: string | null;
  /** Palabras clave seguidas cuya URL posicionada es esta. */
  palabras: string[];
  /** Día (aaaa-mm-dd) de la última inspección, en hora de Madrid. */
  inspeccionadaEn: string | null;
}

export interface IndexacionUi {
  filas: FilaIndexacionUi[];
  truncado: boolean;
  /** Inspecciones gastadas hoy (compartidas con la auditoría) y tope diario. */
  usadasHoy: number;
  limiteDiario: number;
  pendientes: number;
  pendientesMax: number;
}

export function filtrarIndexacion(filas: readonly FilaIndexacionUi[], opciones: { estado: FiltroIndexacion; q?: string }): FilaIndexacionUi[] {
  const q = opciones.q?.trim().toLowerCase() ?? "";
  return filas.filter((f) => (opciones.estado === "todas" || f.estado === opciones.estado) && (q === "" || f.url.toLowerCase().includes(q) || f.palabras.some((p) => p.toLowerCase().includes(q))));
}
