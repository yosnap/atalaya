import { z } from "zod";

/**
 * Alcances de las claves de API. Son aditivos y no se implican entre sí: una clave con
 * `escritura:nucleo` no puede leer salvo que también tenga `lectura`.
 */
export const SCOPES = ["lectura", "escritura:nucleo", "escritura:seo", "escritura:campanas", "escritura:analiticas"] as const;
export type Scope = (typeof SCOPES)[number];

export const scopeSchema = z.enum(SCOPES);
export const scopeListSchema = z.array(scopeSchema).min(1, "Indica al menos un alcance.").max(SCOPES.length);

/**
 * Un alcance requerido por una ruta o una herramienta MCP, y el módulo al que pertenece (si lo hay).
 * Los registros de rutas de la API y de herramientas del MCP los producen; de ellos salen las
 * pruebas de aislamiento entre espacios y la matriz de respuestas 403.
 */
export interface AccessRequirement {
  /** `ruta` para la API REST, `herramienta` para el servidor MCP. */
  kind: "ruta" | "herramienta";
  /** Método y ruta (`GET /api/v1/health`) o nombre de la herramienta. */
  id: string;
  scope: Scope;
  /** Módulo fijo, o `parametro` si lo elige la petición (por ejemplo `?module=`). */
  module?: "seo" | "analiticas" | "campanas" | "parametro";
}

export type ScopeDecision = { allowed: true } | { allowed: false; missing: Scope };

/** Decide si los alcances concedidos cubren el requerido. */
export function checkScope(granted: readonly Scope[], required: Scope): ScopeDecision {
  return granted.includes(required) ? { allowed: true } : { allowed: false, missing: required };
}
