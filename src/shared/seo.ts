import { z } from "zod";
/** Constantes compartidas del módulo SEO (esquema de base de datos, validación y servidor). */

export const SEO_DEVICES = ["escritorio", "movil"] as const;
export type SeoDevice = (typeof SEO_DEVICES)[number];

/** Por defecto: España, español y escritorio; el móvil es opcional por palabra y empieza apagado (códigos de DataForSEO). */
export const SEO_DEFAULT_LOCATION_CODE = 2724;
export const SEO_DEFAULT_LANGUAGE_CODE = "es";
export const SEO_DEFAULT_DEVICE: SeoDevice = "escritorio";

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
    explicacion: "Datos SEO avanzados no confirmó el lanzamiento de la tarea; puede que se cobre igualmente.",
  },
  modulo_apagado: {
    etiqueta: "El módulo de SEO estaba apagado",
    explicacion: "La auditoría se canceló porque el módulo de SEO de esta web estaba desactivado.",
  },
  funcion_apagada: {
    etiqueta: "La función estaba apagada",
    explicacion: "La auditoría se cerró porque la función de auditoría de esta web estaba apagada. Enciéndela en Consumo para volver a solicitarla.",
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
    etiqueta: "Sin cuenta de Datos SEO avanzados",
    explicacion: "No hay cuenta de Datos SEO avanzados conectada en Integraciones.",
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
/**
 * Estados que admite la base. `excluido` lo ponen las reglas de exclusión de la web y no se ofrece en la interfaz, REST ni MCP:
 * una exclusión saca el problema de todas las lecturas, igual que si no existiera, sin borrarlo.
 */
export const SEO_ISSUE_STATUSES_DB = [...SEO_ISSUE_STATUSES, "excluido"] as const;

export const SEO_COST_KINDS = ["posiciones", "auditoria", "investigacion", "competidores", "backlinks", "llm"] as const;
export type SeoCostKind = (typeof SEO_COST_KINDS)[number];
/** Funciones de pago que se encienden y apagan por web. Lista cerrada; el rastreador de páginas entrará con su propia migración. */
export const SEO_FEATURES = ["auditoria", "posiciones", "competidores", "backlinks", "investigacion", "enriquecimiento", "geo"] as const;
export type SeoFeature = (typeof SEO_FEATURES)[number];
export const featureSchema = z.enum(SEO_FEATURES);
/** Prefijo de la referencia de gasto que distingue la investigación del enriquecimiento (ambos son `kind = "investigacion"`). */
export const SEO_REFERENCE_PREFIX = { investigacion: "inv:", enriquecimiento: "enr:" } as const;

/** Función que gobierna cada tipo de gasto; `investigacion` se reparte entre dos funciones por el prefijo de la referencia. `llm` lo gobierna `geo`. */
export function funcionesDeGasto(kind: SeoCostKind): readonly SeoFeature[] {
  switch (kind) {
    case "posiciones": return ["posiciones"];
    case "auditoria": return ["auditoria"];
    case "competidores": return ["competidores"];
    case "backlinks": return ["backlinks"];
    case "investigacion": return ["investigacion", "enriquecimiento"];
    case "llm": return ["geo"];
  }
}

/** Nombre en claro de cada función de pago, para la interfaz. */
export const SEO_FEATURE_LABELS: Record<SeoFeature, string> = {
  auditoria: "Auditoría",
  posiciones: "Posiciones",
  competidores: "Competidores",
  backlinks: "Backlinks",
  investigacion: "Investigación de palabras clave",
  enriquecimiento: "Enriquecimiento de consultas",
  geo: "Visibilidad en IA",
};

export const SEO_COST_STATUSES = ["reservado", "confirmado", "liberado"] as const;
export type SeoCostStatus = (typeof SEO_COST_STATUSES)[number];

/** Presupuesto mensual por defecto de DataForSEO por espacio, en USD (0 apaga todo gasto).
 *  40 USD desde el 04/12/2026 (D-i): con 15, las posiciones al tope ya comprometían el 96-99 % y las
 *  funciones de la fase 7 (investigación, competidores, GEO) nacierían muertas por presupuesto.
 *  Los espacios existentes conservan el valor que tengan guardado; el defecto solo afecta a los nuevos. */
export const SEO_DEFAULT_MONTHLY_BUDGET_USD = 40;
/** Presupuesto mensual editable: de 0 (apaga todo gasto) a un tope razonable, con céntimos. */
/** Tipo de cambio USD a EUR del espacio: acepta coma decimal, entre 0,1 y 10 y hasta 4 decimales. */
export const tipoCambioSchema = z
  .preprocess((v) => (typeof v === "string" ? Number(v.trim().replace(",", ".") || Number.NaN) : v), z.number({ error: "Escribe un tipo de cambio, por ejemplo 0,92" }).finite("Escribe un tipo de cambio, por ejemplo 0,92").min(0.1, "El tipo de cambio debe estar entre 0,1 y 10").max(10, "El tipo de cambio debe estar entre 0,1 y 10"))
  .refine((v) => Math.abs(v * 10_000 - Math.round(v * 10_000)) < 1e-6, "Usa como máximo 4 decimales");

export const seoBudgetSchema = z.number({ error: "Escribe un importe" }).finite("Escribe un importe").min(0, "El presupuesto no puede ser negativo").max(10_000, "El presupuesto es demasiado alto");

/** Minúsculas, espacios colapsados y recortados; sin saltos de línea. Devuelve `null` si queda vacía o es demasiado larga. */
export function normalizeKeyword(texto: string): string | null {
  const normalizada = texto.toLowerCase().replace(/\s+/g, " ").trim();
  if (normalizada.length === 0 || normalizada.length > SEO_KEYWORD_MAX_LENGTH) return null;
  return normalizada;
}

/** Normaliza un dominio: minúsculas, sin `www.`, sin ruta ni puerto. `null` si no es un dominio válido. */
export function normalizeDomain(texto: string): string | null {
  let limpio = texto.trim().toLowerCase();
  limpio = limpio.replace(/^[a-z][a-z0-9+.-]*:\/\//, ""); // quita el esquema si lo trae
  limpio = limpio.split("/")[0]!.split("?")[0]!.split("#")[0]!;
  if (limpio.startsWith("www.")) limpio = limpio.slice(4);
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(limpio)) return null;
  if (limpio.length > 253) return null;
  return limpio;
}

// ── Investigación de palabras clave, competidores y GEO ─────────────────────────────────────────────

/** Investigación de palabras clave: tope de filas guardadas por web y tamaño máximo de lote de inserción. */
export const SEO_RESEARCH_MAX_ROWS_PER_SITE = 500;
export const SEO_RESEARCH_BATCH_MAX = 200;
/** Ítems pedidos por llamada a Labs durante una investigación (sugerencias y palabras relacionadas). */
export const SEO_RESEARCH_ITEMS_LIMIT = 100;

/** Competidores: tope de dominios por web y palabras leídas por competidor en cada pasada. */
export const SEO_MAX_COMPETITORS = 5;
export const SEO_COMPETITOR_RANK_LIMIT = 100;
export const SEO_COMPETITOR_DOMAIN_MAX = 253;
/** Dominios que enlazan que se guardan por lectura mensual de backlinks (de más a menos autoridad). */
export const SEO_BACKLINKS_TOP_LIMIT = 100;

/** GEO: preguntas activas por web, familias de modelo usadas y longitudes de texto. */
export const SEO_MAX_LLM_QUESTIONS = 20;
export const SEO_MAX_LLM_PROVIDERS = 3;
/** Familias de modelo de la AI Optimization API de DataForSEO (verificadas el 04/12/2026). */
export const SEO_LLM_PROVIDERS = ["chat_gpt", "claude", "gemini", "perplexity"] as const;
export type SeoLlmProvider = (typeof SEO_LLM_PROVIDERS)[number];
export const SEO_LLM_QUESTION_MAX_LENGTH = 500;
/** Tope del texto de respuesta guardado (la respuesta completa puede ser más larga; se trunca al guardar). */
export const SEO_LLM_ANSWER_MAX_LENGTH = 20_000;

/** Estados del ciclo de vida de una tarea de GEO (una pregunta × familia × semana). */
export const SEO_LLM_TASK_STATUSES = ["pendiente", "enviada", "terminada", "fallida", "cancelada"] as const;
export type SeoLlmTaskStatus = (typeof SEO_LLM_TASK_STATUSES)[number];
/** Estados en los que la tarea sigue en curso: no se lanza otra vez por esa (pregunta, familia, semana). */
export const SEO_LLM_TASK_ACTIVE_STATUSES = ["pendiente", "enviada"] as const satisfies readonly SeoLlmTaskStatus[];
