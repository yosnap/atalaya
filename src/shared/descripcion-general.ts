import { z } from "zod";
import { CONNECTION_SOURCES } from "./connection-sources";
import type { SeccionUi } from "./alertas-ui";
import type { RastreoElegibleUi } from "./rastreador-ui";

export const entradaDescripcionGeneral = z.object({ siteId: z.uuid(), rastreo: z.uuid().optional().catch(undefined) });

/** Búsqueda de la descripción general: fuente de analíticas conocida y rastreo válido; lo demás se descarta. */
export function busquedaDescripcionGeneral(entrada: Record<string, unknown>): { fuente?: string; rastreo?: string } {
  const rastreo = z.uuid().optional().catch(undefined).parse(entrada.rastreo);
  const fuente = typeof entrada.fuente === "string" && (CONNECTION_SOURCES as readonly string[]).includes(entrada.fuente) ? entrada.fuente : undefined;
  return { fuente, rastreo };
}

/** Zona en la que se muestran las fechas del rastreo y en la que se agrupa el histórico: la misma, para que coincidan. */
export const ZONA_RASTREO = "Europe/Madrid";

const DIA_EN_ZONA = new Intl.DateTimeFormat("sv-SE", { timeZone: ZONA_RASTREO, year: "numeric", month: "2-digit", day: "2-digit" });

/**
 * Puntos de la gráfica de puntuación: un punto por día de Europe/Madrid. Con varios rastreos el mismo día manda el último
 * (el histórico llega de más antiguo a más reciente), igual que la fecha de la tarjeta.
 */
export function puntosHistorico(historico: readonly PuntoHistoricoUi[]): { dia: string; valor: number | null }[] {
  const porDia = new Map<string, number | null>();
  for (const p of historico) {
    if (!p.finishedAt) continue;
    const dia = DIA_EN_ZONA.format(new Date(p.finishedAt));
    porDia.delete(dia);
    porDia.set(dia, p.healthScore);
  }
  return [...porDia].map(([dia, valor]) => ({ dia, valor }));
}

export type SeveridadReglaUi = "critica" | "alta" | "media" | "baja";

/** Cambio de una regla de auditoría frente al rastreo terminado anterior. `anterior` y `delta` son null si no hay comparativa. */
export interface DeltaReglaUi {
  code: string;
  titulo: string;
  severidad: SeveridadReglaUi;
  tipo: "contenido" | "tecnico";
  /** Clave del filtro de Páginas del rastreador con el mismo criterio; null si la regla no tiene lista equivalente. */
  filtro: string | null;
  actual: number;
  anterior: number | null;
  delta: number | null;
}

export interface PuntoHistoricoUi {
  id: string;
  finishedAt: string | null;
  healthScore: number | null;
  paginas: number | null;
  /** Configuración con la que se lanzó el rastreo. */
  maxPaginas: number | null;
  javascript: boolean | null;
}

export interface AlcanceRastreoUi {
  paginas: number | null;
  maxPaginas: number | null;
  javascript: boolean | null;
}

/** Alcance de los dos rastreos comparados; `difiere` avisa de que los deltas pueden no ser comparables. */
export interface AlcanceComparativaUi {
  actual: AlcanceRastreoUi;
  anterior: AlcanceRastreoUi;
  difiere: boolean;
}

export interface ComparativaUi {
  auditId: string;
  anteriorId: string | null;
  /** False cuando es la primera auditoría o la anterior no tiene recuentos guardados: no se pintan deltas ni ceros. */
  comparable: boolean;
  reglas: DeltaReglaUi[];
  /** Null si no hay comparativa. */
  alcance: AlcanceComparativaUi | null;
  historico: PuntoHistoricoUi[];
}

export interface CwvMiniUi {
  url: string;
  lcpMs: number | null;
  cls: number | null;
  score: number | null;
}

export interface UptimeMiniUi {
  estado: "operativa" | "operativa_con_fallos" | "caida" | "sin_datos";
  uptime: number | null;
  respuestaMs: number | null;
}

export interface DescripcionGeneralUi extends SeccionUi {
  rastreos: RastreoElegibleUi[];
  rastreoActivo: string | null;
  tieneDetalle: boolean;
  finishedAt: string | null;
  healthScore: number | null;
  paginasRastreadas: number | null;
  /** Páginas afectadas por reglas críticas en el rastreo activo. */
  criticos: number;
  comparativa: ComparativaUi | null;
  /** Se pidió un rastreo por la URL que ya no conserva detalle (o no es de la web): se muestra el último. */
  rastreoNoDisponible: boolean;
  recuentos: { paginas: Record<string, number>; enlaces: Record<string, number>; imagenes: Record<string, number> };
  linksTruncados: boolean;
  imagenesTruncadas: boolean;
  cwv: CwvMiniUi[];
  uptime: UptimeMiniUi | null;
}
