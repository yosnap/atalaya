import { z } from "zod";
import { SEO_AUDIT_MODES, SEO_ISSUE_SEVERITIES, SEO_ISSUE_STATUSES } from "./seo";
import type { SeccionUi } from "./alertas-ui";

/** Estado de vista de las pantallas SEO: va en la URL con textos en español. */
export const TODOS = "todos" as const;
export const busquedaProblemasSchema = z.object({
  estado: z.enum([...SEO_ISSUE_STATUSES, TODOS]).optional().catch(undefined),
  gravedad: z.enum([...SEO_ISSUE_SEVERITIES, TODOS]).optional().catch(undefined),
  cursor: z.string().max(500).optional().catch(undefined),
});
export type BusquedaProblemas = z.infer<typeof busquedaProblemasSchema>;

export const busquedaPosicionesSchema = z.object({ palabra: z.uuid().optional().catch(undefined) });

export const entradaWebSeo = z.object({ siteId: z.uuid() });
export const entradaProblemas = z.object({
  siteId: z.uuid(),
  estado: z.enum([...SEO_ISSUE_STATUSES, TODOS]).default("abierto"),
  gravedad: z.enum([...SEO_ISSUE_SEVERITIES, TODOS]).default(TODOS),
  cursor: z.string().max(500).optional(),
});
export const entradaPalabras = z.object({ siteId: z.uuid(), texto: z.string().min(1, "Escribe al menos una palabra clave").max(40_000, "El texto es demasiado largo") });
export const entradaQuitarPalabra = z.object({ siteId: z.uuid(), keywordId: z.uuid() });
export const entradaAjustesAuditoria = z.object({
  siteId: z.uuid(),
  auditMode: z.enum(SEO_AUDIT_MODES),
  auditMaxPages: z.number({ error: "Escribe un número de páginas" }).int("Usa un número entero").min(1, "Mínimo 1 página"),
  auditJavascript: z.boolean(),
});
export const entradaPresupuesto = z.object({ presupuesto: z.number({ error: "Escribe un importe" }) });

/** Toda pantalla SEO lleva los datos comunes de la sección. */
export type SeccionSeoUi = SeccionUi;
