import { z } from "zod";
import type { SeccionUi } from "./alertas-ui";
import type { RastreoElegibleUi } from "./rastreador-ui";

export const entradaDescripcionGeneral = z.object({ siteId: z.uuid(), rastreo: z.uuid().optional().catch(undefined) });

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
}

export interface ComparativaUi {
  auditId: string;
  anteriorId: string | null;
  /** False cuando es la primera auditoría o la anterior no tiene recuentos guardados: no se pintan deltas ni ceros. */
  comparable: boolean;
  reglas: DeltaReglaUi[];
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
  recuentos: { paginas: Record<string, number>; enlaces: Record<string, number>; imagenes: Record<string, number> };
  linksTruncados: boolean;
  imagenesTruncadas: boolean;
  cwv: CwvMiniUi[];
  uptime: UptimeMiniUi | null;
}
