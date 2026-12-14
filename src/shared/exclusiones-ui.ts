import { z } from "zod";
import { patronExclusionSchema } from "./exclusiones";

export interface ReglaExclusionUi {
  id: string;
  patron: string;
  creadaEn: string;
}

export interface ExclusionesUi {
  reglas: ReglaExclusionUi[];
  maximo: number;
  /** Rutas legales habituales presentes en el último rastreo y que aún no son regla. */
  legalesSugeridas: string[];
  /** Problemas de contenido ocultos hoy por una regla. */
  problemasExcluidos: number;
}

export interface ResultadoExclusionesUi {
  anadidas: number;
  excluidos: number;
  reabiertos: number;
}

export const entradaExclusionesSchema = z.object({ siteId: z.uuid() });
export const entradaAnadirExclusionesSchema = z.object({
  siteId: z.uuid(),
  patron: patronExclusionSchema.optional(),
  legales: z.boolean().default(false),
});
export const entradaQuitarExclusionSchema = z.object({ siteId: z.uuid(), id: z.uuid() });
