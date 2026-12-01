import type { Scope } from "./scopes";

/** Módulos de datos de una web. */
export type ModuloWeb = "seo" | "analiticas" | "campanas";

export type CodigoErrorUi =
  | "sesion_caducada"
  | "sin_permiso"
  | "validacion"
  | "dominio_duplicado"
  | "referencia_duplicada"
  | "no_encontrada"
  | "interno";

/** Error que ve la interfaz: mensaje concreto para la persona; el detalle técnico va al registro. */
export interface ErrorUi {
  code: CodigoErrorUi;
  message: string;
  /** Mensajes por campo (`name`, `domain`, `scopes`...) para mostrarlos junto al campo. */
  fields?: Record<string, string[]>;
}

export type ResultadoUi<T> = { ok: true; data: T } | { ok: false; error: ErrorUi };

export interface EspacioUi {
  workspaceId: string;
  workspaceName: string;
  userName: string;
}

export interface WebUi {
  id: string;
  name: string;
  domain: string;
  /** Instantes en ISO 8601 (UTC). */
  createdAt: string;
  updatedAt: string;
  lastReadAt: string | null;
  modules: ModuloWeb[];
}

export interface ClaveUi {
  id: string;
  name: string;
  prefix: string;
  scopes: Scope[];
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
}

export interface ClaveEmitidaUi extends ClaveUi {
  /** Clave completa: solo existe en esta respuesta. */
  key: string;
}

/** Texto de cada módulo, tal como lo ve la persona. */
export const ETIQUETA_MODULO: Record<ModuloWeb, string> = {
  seo: "SEO",
  analiticas: "Analítica",
  campanas: "Campañas",
};

export const ETIQUETA_ALCANCE: Record<Scope, string> = {
  lectura: "Lectura",
  "escritura:nucleo": "Escritura del núcleo",
  "escritura:seo": "Escritura de SEO",
  "escritura:campanas": "Escritura de campañas",
  "escritura:analiticas": "Escritura de analítica",
};
