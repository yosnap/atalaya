import { z } from "zod";
/** Constantes compartidas del módulo SEO (esquema de base de datos, validación y servidor). */

export const SEO_DEVICES = ["escritorio", "movil"] as const;
export type SeoDevice = (typeof SEO_DEVICES)[number];

/** Por defecto: España, español y móvil (códigos de DataForSEO). */
export const SEO_DEFAULT_LOCATION_CODE = 2724;
export const SEO_DEFAULT_LANGUAGE_CODE = "es";
export const SEO_DEFAULT_DEVICE: SeoDevice = "movil";

/** Máximo de palabras clave activas por web. */
export const SEO_MAX_ACTIVE_KEYWORDS = 100;
export const SEO_KEYWORD_MAX_LENGTH = 200;
/** Posiciones leídas por palabra: los 20 primeros resultados orgánicos (2 SERP). */
export const SEO_RANK_DEPTH = 20;

export const SEO_AUDIT_STATUSES = ["solicitada", "rastreando", "procesando", "terminada", "fallida", "cancelada_por_presupuesto"] as const;
export type SeoAuditStatus = (typeof SEO_AUDIT_STATUSES)[number];
/** Estados en los que la auditoría sigue en curso: solo puede haber una por web. */
export const SEO_AUDIT_ACTIVE_STATUSES = ["solicitada", "rastreando", "procesando"] as const satisfies readonly SeoAuditStatus[];

/** Auditoría a demanda (por defecto) o mensual automática. */
export const SEO_AUDIT_MODES = ["demanda", "mensual"] as const;
export type SeoAuditMode = (typeof SEO_AUDIT_MODES)[number];
export const SEO_AUDIT_DEFAULT_MAX_PAGES = 500;
/** Tope duro de servidor para el número de páginas de una auditoría. */
export const SEO_AUDIT_HARD_MAX_PAGES = 1000;

/** Explicación en claro de cada código de error de una auditoría fallida. Un código desconocido se muestra tal cual. */
export const ERRORES_AUDITORIA: Record<string, { etiqueta: string; explicacion: string }> = {
  lanzamiento_sin_confirmar: {
    etiqueta: "El rastreo no arrancó",
    explicacion: "DataForSEO no confirmó el lanzamiento de la tarea; puede que se cobre igualmente.",
  },
  modulo_apagado: {
    etiqueta: "El módulo de SEO estaba apagado",
    explicacion: "La auditoría se canceló porque el módulo de SEO de esta web estaba desactivado.",
  },
  presupuesto_agotado: {
    etiqueta: "Presupuesto mensual agotado",
    explicacion: "Se alcanzó el presupuesto del mes y no se lanzó la auditoría.",
  },
  rastreo_caducado: {
    etiqueta: "El rastreo caducó",
    explicacion: "La tarea de rastreo caducó antes de empezar; vuelve a solicitar la auditoría.",
  },
  sin_cuenta: {
    etiqueta: "Sin cuenta de DataForSEO",
    explicacion: "No hay cuenta de DataForSEO conectada en Integraciones.",
  },
  sin_tarea: {
    etiqueta: "Sin tarea de rastreo",
    explicacion: "La tarea de rastreo no existe; vuelve a solicitar la auditoría.",
  },
  web_inexistente: {
    etiqueta: "La web ya no existe",
    explicacion: "La web dejó de estar registrada; vuelve a vincularla.",
  },
};

/** Etiqueta y explicación en claro de un código de error de auditoría; si se desconoce, muestra el código sin explicación. */
export function descripcionErrorAuditoria(codigo: string): { etiqueta: string; explicacion: string | null } {
  const conocido = ERRORES_AUDITORIA[codigo];
  if (conocido === undefined) return { etiqueta: codigo, explicacion: null };
  return { etiqueta: conocido.etiqueta, explicacion: conocido.explicacion };
}

export const SEO_ISSUE_SEVERITIES = ["critica", "alta", "media", "baja"] as const;
export type SeoIssueSeverity = (typeof SEO_ISSUE_SEVERITIES)[number];
/** Quién arregla un problema: contiene el código o el contenido. La clasificación vive en el catálogo. */
export const SEO_ISSUE_TIPOS = ["contenido", "tecnico"] as const;
export type SeoIssueTipo = (typeof SEO_ISSUE_TIPOS)[number];

export const SEO_ISSUE_STATUSES = ["abierto", "resuelto", "ignorado"] as const;
export type SeoIssueStatus = (typeof SEO_ISSUE_STATUSES)[number];

export const SEO_COST_KINDS = ["posiciones", "auditoria"] as const;
export type SeoCostKind = (typeof SEO_COST_KINDS)[number];
export const SEO_COST_STATUSES = ["reservado", "confirmado", "liberado"] as const;
export type SeoCostStatus = (typeof SEO_COST_STATUSES)[number];

/** Presupuesto mensual por defecto de DataForSEO por espacio, en USD (0 apaga todo gasto). */
export const SEO_DEFAULT_MONTHLY_BUDGET_USD = 15;
/** Presupuesto mensual editable: de 0 (apaga todo gasto) a un tope razonable, con céntimos. */
export const seoBudgetSchema = z.number({ error: "Escribe un importe" }).finite("Escribe un importe").min(0, "El presupuesto no puede ser negativo").max(10_000, "El presupuesto es demasiado alto");

/** Minúsculas, espacios colapsados y recortados; sin saltos de línea. Devuelve `null` si queda vacía o es demasiado larga. */
export function normalizeKeyword(texto: string): string | null {
  const normalizada = texto.toLowerCase().replace(/\s+/g, " ").trim();
  if (normalizada.length === 0 || normalizada.length > SEO_KEYWORD_MAX_LENGTH) return null;
  return normalizada;
}
