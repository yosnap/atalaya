import type { SeoLlmProvider, SeoLlmTaskStatus } from "../../shared/seo";
import type { WorkspaceData } from "../db";
import { lunesDeMadrid } from "./madrid-week";

export interface PreguntaGeoVista {
  id: string;
  question: string;
  source: "siembra" | "manual";
  confirmada: boolean;
  active: boolean;
}

export interface ResultadoGeoVista {
  questionId: string;
  question: string;
  provider: SeoLlmProvider;
  status: SeoLlmTaskStatus;
  /** Códigos fijos (`sin_resultado`, `respuesta_ilegible`...), nunca texto del proveedor. */
  errorCode: string | null;
  mentioned: boolean | null;
  cited: boolean | null;
  position: number | null;
  /** Se pidió antes de que se reescribiera la pregunta: el texto que se ve no es el que se preguntó. */
  textoCambiado: boolean;
}

export interface VisibilidadIaVista {
  preguntas: PreguntaGeoVista[];
  modelos: SeoLlmProvider[];
  semana: string;
  semanas: string[];
  resultados: ResultadoGeoVista[];
  /** Respuestas terminadas de la semana y cuántas mencionan la web. */
  resumen: { respondidas: number; conMencion: number; citadas: number; pendientes: number; fallidas: number };
}

/**
 * Visibilidad de la web en respuestas de modelos de lenguaje. Solo lee lo guardado: no hace peticiones ni gasta nada.
 * Lo comparten el panel, la API REST y el MCP. La respuesta completa del modelo no se expone: es dato externo.
 */
export async function geoView(data: WorkspaceData, siteId: string, semanaPedida?: string, ahora: Date = new Date()): Promise<VisibilidadIaVista> {
  const [preguntas, modelos, semanas] = await Promise.all([data.seoGeo.listQuestions(siteId), data.seoGeo.getProviders(siteId), data.seoGeo.weeks(siteId, 12)]);
  const semana = semanaPedida && semanas.includes(semanaPedida) ? semanaPedida : (semanas[0] ?? lunesDeMadrid(ahora));
  const filas = await data.seoGeo.weekView(siteId, semana);
  const resultados: ResultadoGeoVista[] = filas.map((f) => ({ questionId: f.questionId, question: f.question, provider: f.provider, status: f.status, errorCode: f.errorCode, mentioned: f.mentioned, cited: f.cited, position: f.position, textoCambiado: f.textoCambiado }));
  // Las respuestas de una redacción anterior se listan, pero no cuentan como visibilidad actual.
  const terminadas = resultados.filter((r) => r.status === "terminada" && !r.textoCambiado);
  return {
    preguntas: preguntas.map((p) => ({ id: p.id, question: p.question, source: p.source, confirmada: p.confirmada, active: p.active })),
    modelos,
    semana,
    semanas,
    resultados,
    resumen: {
      respondidas: terminadas.length,
      conMencion: terminadas.filter((r) => r.mentioned).length,
      citadas: terminadas.filter((r) => r.cited).length,
      pendientes: resultados.filter((r) => r.status === "pendiente" || r.status === "enviada").length,
      fallidas: resultados.filter((r) => r.status === "fallida").length,
    },
  };
}
