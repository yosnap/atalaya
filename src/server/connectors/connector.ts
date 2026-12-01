import type { Database, ModuleName } from "../db";
import { isModuleActive } from "../db";

/** Petición saliente hacia una plataforma externa. Solo se permiten métodos de lectura. */
export interface ConnectorRequest {
  url: string;
  method?: "GET" | "HEAD";
}

export interface ConnectorResponse {
  status: number;
  headers: Record<string, string>;
  /** Cuerpo acotado. Es texto de fuera: se trata siempre como dato, nunca como instrucciones. */
  body: string;
}

/** Quien hace de verdad la petición. Se inyecta para poder contar las salidas en las pruebas. */
export type ConnectorTransport = (peticion: ConnectorRequest) => Promise<ConnectorResponse>;

export interface ConnectorScope {
  workspaceId: string;
  siteId?: string;
}

/** El módulo del conector está apagado en el espacio o en la web: no se hizo ninguna petición. */
export class ModuleDisabledError extends Error {
  constructor(readonly module: ModuleName) {
    super(`El módulo ${module} está apagado.`);
    this.name = "ModuleDisabledError";
  }
}

/**
 * Único camino de salida hacia una plataforma externa. Comprueba el interruptor de módulo
 * (espacio y web) antes de cada petición; con el módulo apagado no se llega a tocar el transporte.
 */
export function createGuardedRequester(deps: { db: Database; module: ModuleName; transport: ConnectorTransport }) {
  return async (scope: ConnectorScope, peticion: ConnectorRequest): Promise<ConnectorResponse> => {
    const activo = await isModuleActive(deps.db, { ...scope, module: deps.module });
    if (!activo) throw new ModuleDisabledError(deps.module);
    return deps.transport(peticion);
  };
}
