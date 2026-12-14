import { z } from "zod";

/** Entrada de la lectura de contadores de la barra: una sola web, siempre del espacio de la sesión. */
export const entradaContadoresBarra = z.object({ siteId: z.uuid() });

/** Gravedad máxima de lo que se cuenta; decide el color de la insignia. */
export type NivelContador = "critica" | "alta" | "media" | "baja" | "informativa";

export interface ContadorBarra {
  total: number;
  nivel: NivelContador;
}

/** Estado del rastreo en curso de la web; null cuando no hay ninguno. */
export interface RastreoEnCurso {
  auditId: string;
  estado: string;
  /** Páginas rastreadas hasta ahora; solo se conoce al pasar a «procesando». */
  paginas: number;
  maximo: number;
}

export interface ContadoresBarraUi {
  /** Por clave de entrada de la barra (`navegacion-web.ts`); una clave ausente no tiene insignia. */
  contadores: Record<string, ContadorBarra>;
  rastreo: RastreoEnCurso | null;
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
