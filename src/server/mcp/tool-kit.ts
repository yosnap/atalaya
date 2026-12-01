import type { z } from "zod";
import type { Scope } from "../../shared/scopes";
import type { ApiKeyGrant } from "../auth/api-key-auth";
import type { ConnectorTransport } from "../connectors/connector";
import type { Database, ModuleName, WorkspaceData } from "../db";

/** Fallo esperado de una herramienta: el mensaje llega tal cual al cliente. */
export class ToolFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolFailure";
  }
}

export interface ToolContext {
  grant: ApiKeyGrant;
  /** Acceso a los datos del espacio de la clave: la única vía para tocar datos. */
  data: WorkspaceData;
  db: Database;
  /** Transporte de los conectores; en las pruebas cuenta las peticiones salientes. */
  transport: ConnectorTransport;
}

/**
 * Una herramienta registrada. Es la única fuente de verdad del MCP: solo se sirve lo que está
 * aquí, `tools/list` sale de este registro y de él salen las pruebas de la matriz de alcances.
 */
export interface McpTool {
  name: string;
  title: string;
  description: string;
  scope: Scope;
  /** Módulo al que pertenece. Con el módulo apagado la herramienta ni se lista ni existe. */
  module?: ModuleName;
  input: z.ZodObject;
  run: (args: never, contexto: ToolContext) => Promise<unknown>;
}

export function defineTool<S extends z.ZodObject>(
  def: Omit<McpTool, "input" | "run"> & { input: S; run: (args: z.infer<S>, contexto: ToolContext) => Promise<unknown> },
): McpTool {
  return def as unknown as McpTool;
}
