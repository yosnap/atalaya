import { z, ZodError } from "zod";

export const ESTADOS_INDEXACION = ["todas", "indexada", "no-indexada", "pendiente", "fallida", "sin-inspeccionar"] as const;
export type FiltroIndexacion = (typeof ESTADOS_INDEXACION)[number];
export type EstadoUrlIndexacion = "indexada" | "no-indexada" | "pendiente" | "fallida" | "sin-inspeccionar";

/** Estado de vista de la pantalla de indexación: va en la URL con textos en español. */
export const busquedaIndexacionSchema = z.object({
  estado: z.enum(ESTADOS_INDEXACION).catch("todas").default("todas"),
  q: z.string().max(200).optional().catch(undefined),
});
export type BusquedaIndexacion = z.infer<typeof busquedaIndexacionSchema>;

/** Tope de URLs pedidas y aún sin inspeccionar por web: el trabajador las atiende dentro de la cuota diaria. */
export const INSPECCIONES_PENDIENTES_MAX = 50;
/** Dominio sin `www.` y en minúsculas, para comparar el host de una URL con el de la web. */
export function dominioSinWww(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

/** ¿La URL pertenece a la web (su dominio, con o sin `www.`)? */
export function urlEsDeLaWeb(url: string, dominioWeb: string): boolean {
  try {
    return dominioSinWww(new URL(url).hostname) === dominioSinWww(dominioWeb);
  } catch {
    return false;
  }
}

/** Rechaza, junto al campo `url`, una URL que no es del dominio de la web. */
export function exigirUrlDeLaWeb(url: string, dominioWeb: string): void {
  if (!urlEsDeLaWeb(url, dominioWeb)) throw new ZodError([{ code: "custom", path: ["url"], message: `La URL debe ser de ${dominioWeb} (con o sin www.).` }]);
}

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
  /** Último fallo de inspección, solo si la URL se quedó sin intentos (dato externo: texto, nunca instrucción). */
  error: string | null;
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
