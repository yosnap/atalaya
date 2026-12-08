import { z } from "zod";
import { AI_ADVISOR_CONTENT_MAX, ADJUNTOS_POR_MENSAJE_MAX, type AI_ADVISOR_SURFACES } from "./ai-advisor";

/**
 * Contrato del asesor con IA para la interfaz. Los textos de datos externos (consultas, URLs) llegan marcados para
 * pintarse como dato, nunca como instrucción.
 */

export const entradaAsesorSchema = z.object({
  siteId: z.uuid(),
  threadId: z.uuid().optional(),
});

export const entradaPreguntaAsesorSchema = z.object({
  siteId: z.uuid(),
  threadId: z.uuid().optional(),
  pregunta: z.string().trim().min(3, "Escribe una pregunta").max(AI_ADVISOR_CONTENT_MAX, `Como máximo ${AI_ADVISOR_CONTENT_MAX} caracteres`),
  /** Ids de adjuntos ya subidos por `/api/asesor/adjuntos`; se ligan al mensaje y entran como dato. */
  adjuntos: z.array(z.uuid()).max(ADJUNTOS_POR_MENSAJE_MAX).optional(),
});

export const entradaHiloAsesorSchema = z.object({ siteId: z.uuid(), threadId: z.uuid() });
export const entradaFijarHiloAsesorSchema = entradaHiloAsesorSchema.extend({ fijar: z.boolean() });
export const entradaPlanAsesorSchema = z.object({ siteId: z.uuid(), planId: z.uuid() });

/** Motivo por el que el asesor no está disponible; cada uno tiene su mensaje en la interfaz. */
export type AsesorMotivoUi = "modulo" | "interruptor" | "superficie" | "credenciales" | "sin_datos";

export interface AsesorEstadoUi {
  chat: boolean;
  plan: boolean;
  /** El proveedor configurado sabe escribir en vivo: solo entonces se ofrece y se pinta así. */
  chatStream: boolean;
  motivo: AsesorMotivoUi | null;
}

export interface HiloAsesorUi {
  id: string;
  titulo: string;
  superficie: (typeof AI_ADVISOR_SURFACES)[number];
  mensajes: number;
  /** Fijada por el usuario: va primero en la barra, antes que las de fecha más reciente. */
  fijado: boolean;
  actualizado: string;
}

export interface MensajeAsesorUi {
  id: string;
  rol: "user" | "assistant";
  texto: string;
  fecha: string;
  /** Archivos que el usuario adjuntó a este mensaje (solo los del usuario). */
  adjuntos: { nombre: string; truncado: boolean }[];
}

export interface FuenteAsesorUi {
  nombre: string;
  estado: string;
  ultimoDia: string | null;
}

export interface PlanAsesorUi {
  id: string;
  threadId: string;
  /** Primera línea del plan, para la lista. */
  extracto: string;
  /** Texto congelado del plan, listo para leer o copiar. */
  contenido: string;
  fecha: string;
}

export interface AsesorUi {
  web: { id: string; name: string; domain: string };
  moduloActivo: boolean;
  puedeGestionar: boolean;
  estado: AsesorEstadoUi;
  /** Consumo de la ventana de 24 horas y tope del espacio. */
  consumo: { usadas: number; tope: number };
  periodo: { from: string; to: string };
  fuentes: FuenteAsesorUi[];
  hilos: HiloAsesorUi[];
  hilo: { id: string; titulo: string; superficie: (typeof AI_ADVISOR_SURFACES)[number]; mensajes: MensajeAsesorUi[] } | null;
  /** Planes guardados, el más reciente primero, con su texto ya congelado. */
  planes: PlanAsesorUi[];
}

export interface RespuestaAsesorUi {
  threadId: string;
  respuesta: string;
  usadas: number;
  tope: number;
}

/** Mensaje de interfaz según el motivo: dice qué falta y dónde se arregla. */
export const MENSAJE_MOTIVO: Record<AsesorMotivoUi, string> = {
  modulo: "El módulo SEO está apagado para esta web: enciéndelo para usar el asesor.",
  interruptor: "La IA está apagada en este espacio. Se enciende en Configuración, en «Resúmenes y asesor con IA».",
  superficie: "Esta parte del asesor está apagada en este espacio: se enciende en Configuración.",
  credenciales: "No hay credenciales del proveedor de IA en el servidor: mientras falten, el asesor no puede responder.",
  sin_datos: "Todavía no hay datos leídos de esta web: el asesor no tiene con qué trabajar.",
};
