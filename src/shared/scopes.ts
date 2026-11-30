import { z } from "zod";

/**
 * Alcances de las claves de API. Son aditivos y no se implican entre sí: una clave con
 * `escritura:nucleo` no puede leer salvo que también tenga `lectura`.
 */
export const SCOPES = ["lectura", "escritura:nucleo", "escritura:seo", "escritura:campanas", "escritura:analiticas"] as const;
export type Scope = (typeof SCOPES)[number];

export const scopeSchema = z.enum(SCOPES);
export const scopeListSchema = z.array(scopeSchema).min(1, "Indica al menos un alcance.").max(SCOPES.length);

/** Un alcance requerido por una ruta o una herramienta MCP, y el módulo al que pertenece (si lo hay). */
export interface AccessRequirement {
  /** `ruta` para la API REST, `herramienta` para el servidor MCP. */
  kind: "ruta" | "herramienta";
  /** Método y ruta (`GET /health`) o nombre de la herramienta. */
  id: string;
  scope: Scope;
  module?: "seo" | "analiticas" | "campanas";
}

/**
 * Matriz de alcance como dato. De ella salen las pruebas de 403 por celda cuando existan la
 * API y el MCP. Las rutas y herramientas se añaden aquí al crearlas; una ruta que no figure
 * no se sirve.
 */
export const ACCESS_MATRIX: readonly AccessRequirement[] = [
  { kind: "ruta", id: "GET /api/v1/health", scope: "lectura" },
  { kind: "ruta", id: "GET /api/v1/sites", scope: "lectura" },
  { kind: "ruta", id: "POST /api/v1/sites", scope: "escritura:nucleo" },
  { kind: "ruta", id: "GET /api/v1/sites/:id/metrics", scope: "lectura" },
];

export type ScopeDecision = { allowed: true } | { allowed: false; missing: Scope };

/** Decide si los alcances concedidos cubren el requerido. */
export function checkScope(granted: readonly Scope[], required: Scope): ScopeDecision {
  return granted.includes(required) ? { allowed: true } : { allowed: false, missing: required };
}
