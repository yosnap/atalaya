import { z } from "zod";
import { SEO_AUDIT_MODES, SEO_KEYWORD_MAX_LENGTH, SEO_LLM_PROVIDERS, SEO_LLM_QUESTION_MAX_LENGTH, SEO_MAX_LLM_PROVIDERS, SEO_COMPETITOR_DOMAIN_MAX, normalizeDomain, seoBudgetSchema, SEO_ISSUE_SEVERITIES, SEO_ISSUE_STATUSES, SEO_ISSUE_TIPOS } from "./seo";
import type { SeccionUi } from "./alertas-ui";

/** Estado de vista de las pantallas SEO: va en la URL con textos en español. */
export const TODOS = "todos" as const;
export const busquedaProblemasSchema = z.object({
  estado: z.enum([...SEO_ISSUE_STATUSES, TODOS]).optional().catch(undefined),
  gravedad: z.enum([...SEO_ISSUE_SEVERITIES, TODOS]).optional().catch(undefined),
  tipo: z.enum([...SEO_ISSUE_TIPOS, TODOS]).optional().catch(undefined),
});
export type BusquedaProblemas = z.infer<typeof busquedaProblemasSchema>;
export type FiltroEstado = NonNullable<BusquedaProblemas["estado"]>;
export type FiltroGravedad = NonNullable<BusquedaProblemas["gravedad"]>;
export type FiltroTipo = NonNullable<BusquedaProblemas["tipo"]>;

const estadoSchema = z.enum([...SEO_ISSUE_STATUSES, TODOS]);
const gravedadSchema = z.enum([...SEO_ISSUE_SEVERITIES, TODOS]);
const tipoSchema = z.enum([...SEO_ISSUE_TIPOS, TODOS]);
/** Guardas de tipo para los valores de los selectores de filtro: sin conversiones forzadas. */
export const esFiltroTipo = (valor: unknown): valor is FiltroTipo => tipoSchema.safeParse(valor).success;
export const esFiltroEstado = (valor: unknown): valor is FiltroEstado => estadoSchema.safeParse(valor).success;
export const esFiltroGravedad = (valor: unknown): valor is FiltroGravedad => gravedadSchema.safeParse(valor).success;

/** La palabra elegida va en la URL como texto legible (`zapatos-de-piel`), nunca como identificador interno. */
export const busquedaPosicionesSchema = z.object({ palabra: z.string().max(100).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).optional().catch(undefined) });

/** Texto de una palabra clave convertido en slug: minúsculas, sin tildes y con guiones. */
export function slugDePalabra(texto: string): string {
  const slug = texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return slug === "" ? "palabra" : slug;
}

/**
 * Slug único por palabra. Si dos palabras (otro dispositivo o ubicación, o textos que difieren solo en signos)
 * dan el mismo slug, la primera por identificador lo conserva y las demás añaden `-2`, `-3`... de forma estable.
 */
export function slugsDePalabras(palabras: readonly { id: string; keyword: string }[]): Map<string, string> {
  const usados = new Set<string>();
  const resultado = new Map<string, string>();
  for (const p of [...palabras].sort((a, b) => a.id.localeCompare(b.id))) {
    const base = slugDePalabra(p.keyword);
    let candidato = base;
    for (let n = 2; usados.has(candidato); n++) candidato = `${base}-${n}`;
    usados.add(candidato);
    resultado.set(p.id, candidato);
  }
  return resultado;
}

export const entradaWebSeo = z.object({ siteId: z.uuid() });
/** El detalle de una auditoría concreta: sus datos y los problemas que encontró. */
export const entradaAuditoriaDetalle = z.object({ siteId: z.uuid(), auditId: z.uuid() });
/** Los grupos de problemas se filtran solo por gravedad; el estado se aplica al desplegar un grupo. */
export const entradaProblemas = z.object({
  siteId: z.uuid(),
  gravedad: z.enum([...SEO_ISSUE_SEVERITIES, TODOS]).default(TODOS),
});
/** Los problemas de un grupo (una comprobación), paginados por cursor y filtrados por estado. */
export const entradaProblemasGrupo = z.object({
  siteId: z.uuid(),
  checkCode: z.string().min(1).max(100),
  estado: z.enum([...SEO_ISSUE_STATUSES, TODOS]).default("abierto"),
  cursor: z.string().max(500).optional(),
});
/** Acción manual sobre un problema suelto: resolver, ignorar o deshacer lo ignorado. */
export const entradaAccionProblema = z.object({
  siteId: z.uuid(),
  accion: z.enum(["resolver", "ignorar", "deshacer"]),
  publicId: z.string().regex(/^iss_[a-z2-7]{20}$/, "Identificador de problema no válido"),
});
/** Acción por lote sobre un grupo (una comprobación): resolver o ignorar sus abiertos, con tope de filas. */
export const entradaAccionGrupo = z.object({
  siteId: z.uuid(),
  accion: z.enum(["resolver", "ignorar"]),
  checkCode: z.string().min(1).max(100),
});
/** Selección global: los abiertos que cumplen los filtros de la vista, con tope de 200. */
export const entradaIdsProblemas = z.object({
  siteId: z.uuid(),
  gravedad: z.enum([...SEO_ISSUE_SEVERITIES, TODOS]).default(TODOS),
  tipo: z.enum([...SEO_ISSUE_TIPOS, TODOS]).default(TODOS),
});
/** Acción masiva sobre los problemas seleccionados: mismos identificadores válidos y tope que el contexto. */
export const entradaAccionSeleccion = z.object({
  siteId: z.uuid(),
  accion: z.enum(["resolver", "ignorar"]),
  ids: z.array(z.string().regex(/^iss_[a-z2-7]{20}$/, "Identificador de problema no válido")).min(1).max(200),
});
/** Contexto copiable: de 1 a 200 problemas de la misma web (el detalle usa uno; la selección, varios). */
export const entradaContextoSeleccion = z.object({
  siteId: z.uuid(),
  ids: z.array(z.string().regex(/^iss_[a-z2-7]{20}$/, "Identificador de problema no válido")).min(1).max(200),
});
/** El plan de acción se genera para una web entera (todos sus problemas abiertos), sin filtros de vista. */
export const entradaPlanAccion = z.object({ siteId: z.uuid() });
export const entradaPalabras = z.object({ siteId: z.uuid(), texto: z.string().min(1, "Escribe al menos una palabra clave").max(40_000, "El texto es demasiado largo") });
export const entradaQuitarPalabra = z.object({ siteId: z.uuid(), keywordId: z.uuid() });

/** Seguir una consulta de Search Console como palabra clave (una por acción; el alta la hace `addMany`). */
export const entradaSeguirConsulta = z.object({
  siteId: z.uuid(),
  consulta: z.string().trim().min(1, "Escribe la consulta a seguir").max(SEO_KEYWORD_MAX_LENGTH, `Como máximo ${SEO_KEYWORD_MAX_LENGTH} caracteres`),
});

/** Órdenes de la lista completa de consultas de Search Console. */
export const CONSULTAS_ORDENES = ["clics", "impresiones", "posicion"] as const;

/** Estado de vista de la lista de consultas: filtro de texto, orden y página, con valores por defecto sin error. */
export const busquedaConsultasSeoSchema = z.object({
  filtro: z.string().max(100).optional().catch(undefined),
  orden: z.enum(CONSULTAS_ORDENES).optional().catch(undefined),
  pagina: z.coerce.number().int().min(1).optional().catch(undefined),
});
export type BusquedaConsultasSeo = z.infer<typeof busquedaConsultasSeoSchema>;

/** Entrada de la lectura de consultas: los valores de la URL con sus defectos ya aplicados. */
export const entradaConsultasSeo = z.object({
  siteId: z.uuid(),
  filtro: z.string().max(100).catch(""),
  orden: z.enum(CONSULTAS_ORDENES).catch("clics"),
  pagina: z.coerce.number().int().min(1).catch(1),
});
export const entradaAjustesAuditoria = z.object({
  siteId: z.uuid(),
  auditMode: z.enum(SEO_AUDIT_MODES),
  auditMaxPages: z.number({ error: "Escribe un número de páginas" }).int("Usa un número entero").min(1, "Mínimo 1 página"),
  auditJavascript: z.boolean(),
});
export const entradaPresupuesto = z.object({ presupuesto: seoBudgetSchema });

/** Investigación a demanda de palabras clave (solo panel, con permiso de escritura; REST y MCP solo leen). */
export const entradaInvestigar = z.object({
  siteId: z.uuid(),
  semilla: z.string().trim().min(1, "Escribe la palabra semilla").max(SEO_KEYWORD_MAX_LENGTH, `Como máximo ${SEO_KEYWORD_MAX_LENGTH} caracteres`),
});

/** Promocionar una palabra investigada al seguimiento (una por acción; el alta la hace `addMany`). */
export const entradaPromoverInvestigada = z.object({ siteId: z.uuid(), filaId: z.uuid() });

/** Estado de vista de la página de investigación: investigación seleccionada y página del histórico. */
export const busquedaInvestigacionSchema = z.object({
  run: z.uuid().optional().catch(undefined),
  pagina: z.coerce.number().int().min(1).optional().catch(undefined),
});
export type BusquedaInvestigacion = z.infer<typeof busquedaInvestigacionSchema>;

/** Entrada de la lectura de investigaciones: los valores de la URL con sus defectos ya aplicados. */
export const entradaInvestigacion = z.object({
  siteId: z.uuid(),
  run: z.uuid().optional(),
  pagina: z.coerce.number().int().min(1).catch(1),
});

/** Toda pantalla SEO lleva los datos comunes de la sección. */
export type SeccionSeoUi = SeccionUi;

/** Competidores: alta por dominio (se normaliza en servidor: sin esquema, ruta ni `www.`). */
export const entradaCompetidor = z.object({
  siteId: z.uuid(),
  domain: z
    .string()
    .trim()
    .min(1, "Escribe el dominio del competidor")
    .max(SEO_COMPETITOR_DOMAIN_MAX, `Como máximo ${SEO_COMPETITOR_DOMAIN_MAX} caracteres`)
    .refine((d) => normalizeDomain(d) !== null, "Escribe un dominio válido, por ejemplo competidor.com"),
});
export const entradaCompetidorCambio = z.object({ siteId: z.uuid(), competitorId: z.uuid(), active: z.boolean() });

/** Vistas de la pantalla de competidores, cada una con su URL. */
export const VISTAS_COMPETIDORES = ["oportunidades", "ventajas", "competidores"] as const;
export const busquedaCompetidoresSchema = z.object({
  vista: z.enum(VISTAS_COMPETIDORES).optional().catch(undefined),
});
export type BusquedaCompetidores = z.infer<typeof busquedaCompetidoresSchema>;

/** Visibilidad en IA: pestañas con URL propia y semana elegida por la URL (lunes, `AAAA-MM-DD`). */
export const VISTAS_VISIBILIDAD_IA = ["visibilidad", "preguntas", "modelos"] as const;
export const busquedaVisibilidadIaSchema = z.object({
  vista: z.enum(VISTAS_VISIBILIDAD_IA).optional().catch(undefined),
  semana: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
});
export type BusquedaVisibilidadIa = z.infer<typeof busquedaVisibilidadIaSchema>;
export const entradaVisibilidadIa = z.object({ siteId: z.uuid(), semana: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
export const entradaPreguntaIa = z.object({ siteId: z.uuid(), question: z.string().trim().min(1, "Escribe una pregunta").max(SEO_LLM_QUESTION_MAX_LENGTH, `Como máximo ${SEO_LLM_QUESTION_MAX_LENGTH} caracteres`) });
export const entradaPreguntaIaCambio = z.object({ siteId: z.uuid(), questionId: z.uuid(), active: z.boolean().optional(), confirmar: z.boolean().optional(), question: z.string().trim().min(1).max(SEO_LLM_QUESTION_MAX_LENGTH).optional() });
export const entradaModelosIa = z.object({ siteId: z.uuid(), modelos: z.array(z.enum(SEO_LLM_PROVIDERS)).max(SEO_MAX_LLM_PROVIDERS, `Como máximo ${SEO_MAX_LLM_PROVIDERS} modelos por web`) });
export const entradaWebIa = z.object({ siteId: z.uuid() });

/** Backlinks: lectura mensual elegida por la URL (`AAAA-MM`); sin valor, la más reciente. */
export const busquedaBacklinksSchema = z.object({
  mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional().catch(undefined),
});
export type BusquedaBacklinks = z.infer<typeof busquedaBacklinksSchema>;
export const entradaBacklinks = z.object({ siteId: z.uuid(), mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() });
