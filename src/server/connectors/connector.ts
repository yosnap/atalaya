import type { Database, ModuleName } from "../db";
import { isModuleActive } from "../db";
import { isIssuedSpendPermit, SpendPermitRequiredError, type SpendPermit } from "./spend-permit";
import type { WritePermit } from "./write-permit";

/** Cuerpo máximo de una petición saliente, en bytes. */
export const MAX_REQUEST_BODY_BYTES = 1024 * 1024;

/**
 * Petición saliente hacia una plataforma externa. `Authorization` no se puede pasar aquí: la añade
 * solo el requester a partir de la credencial de la conexión. `timeoutMs` y `maxBytes` los fija
 * quien llama por petición; si la respuesta supera `maxBytes` se lanza `ResponseTooLargeError`.
 */
export interface ConnectorRequest {
  url: string;
  /**
   * Nunca `DELETE`: nada borra en una plataforma externa. La lista cerrada de escritura solo admite
   * `POST`, `PATCH` y `PUT`, y hay una prueba que lo exige.
   */
  method?: "GET" | "HEAD" | "POST" | "PATCH" | "PUT";
  headers?: Record<string, string>;
  /** Cuerpo en texto (p. ej. JSON o formulario). Acotado a `MAX_REQUEST_BODY_BYTES`. */
  body?: string;
  timeoutMs?: number;
  maxBytes?: number;
  /**
   * Modo flujo (p. ej. SSE): el cuerpo no se acumula, cada trozo de texto llega a este manejador y
   * la petición termina cuando el servidor cierra, cuando el manejador llama a `parar`, al agotar
   * `timeoutMs` (tiempo total) o al superar `maxBytes` en total (`ResponseTooLargeError`).
   */
  onData?: (trozo: string, parar: () => void) => void;
  /** Permite al llamador cortar la petición (y su conexión) sin esperar a `timeoutMs`. */
  signal?: AbortSignal;
  /** Permiso del presupuesto, obligatorio en las llamadas de pago (`paid` en la lista cerrada). */
  spendPermit?: SpendPermit;
  /** Permiso de escritura, obligatorio en toda llamada de la lista cerrada de escritura. */
  writePermit?: WritePermit;
}

/** La respuesta superó el tamaño máximo permitido: nunca se devuelve un cuerpo cortado. */
export class ResponseTooLargeError extends Error {
  constructor(readonly maxBytes: number) {
    super(`La respuesta supera el máximo de ${maxBytes} bytes.`);
    this.name = "ResponseTooLargeError";
  }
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

interface RequesterBase {
  transport: ConnectorTransport;
  /** Credencial de la conexión (valor completo de `Authorization`). Solo el requester la usa. */
  getAuthorization?: (scope: ConnectorScope) => Promise<string | undefined> | string | undefined;
  /**
   * Credencial que viaja en la consulta de la URL (p. ej. la clave `key` de las APIs públicas de Google).
   * Solo el requester la añade; si la URL del llamador ya trae ese parámetro, se rechaza.
   */
  getQueryAuth?: (scope: ConnectorScope) => Promise<{ name: string; value: string } | undefined> | { name: string; value: string } | undefined;
}

/** El cerrojo de una conexión sin módulo propio (p. ej. una cuenta CRMDev) está cerrado. */
export class ConnectorInactiveError extends Error {
  constructor(readonly label: string) {
    super(`El conector ${label} no está activo.`);
    this.name = "ConnectorInactiveError";
  }
}

export type GuardedRequesterDeps = RequesterBase &
  (
    | { db: Database; module: ModuleName; isActive?: undefined }
    | {
        /** Cerrojo previo a cada salida (módulo, cuenta activa...). */
        isActive: (scope: ConnectorScope) => Promise<boolean> | boolean;
        /** Con módulo, el cerrojo cerrado lanza `ModuleDisabledError`; sin él, `ConnectorInactiveError`. */
        module?: ModuleName;
        label?: string;
        db?: undefined;
      }
  );

function quitarSecreto(error: unknown, secreto: string | undefined): unknown {
  if (!secreto || !(error instanceof Error) || !error.message.includes(secreto)) return error;
  const limpio = new Error(error.message.split(secreto).join("[REDACTADO]"));
  limpio.name = error.name;
  return limpio;
}

/**
 * Único camino de salida hacia una plataforma externa. Comprueba el cerrojo (`isActive`, o el
 * interruptor de módulo por espacio y web) antes de cada petición; con el cerrojo cerrado no se
 * llega a tocar el transporte. `Authorization` solo la añade este requester.
 */
export function createGuardedRequester(deps: GuardedRequesterDeps) {
  const activo = (scope: ConnectorScope) =>
    deps.isActive ? deps.isActive(scope) : isModuleActive(deps.db, { ...scope, module: deps.module });
  const cerrado = () => (deps.module ? new ModuleDisabledError(deps.module) : new ConnectorInactiveError(deps.label ?? "externo"));
  return async (scope: ConnectorScope, peticion: ConnectorRequest): Promise<ConnectorResponse> => {
    if (Object.keys(peticion.headers ?? {}).some((nombre) => nombre.toLowerCase() === "authorization")) {
      throw new Error("La cabecera Authorization la añade el requester; el llamador no puede pasarla.");
    }
    if (peticion.body !== undefined && Buffer.byteLength(peticion.body) > MAX_REQUEST_BODY_BYTES) {
      throw new Error("El cuerpo de la petición supera el máximo permitido.");
    }
    if (peticion.spendPermit !== undefined && (!isIssuedSpendPermit(peticion.spendPermit) || peticion.spendPermit.workspaceId !== scope.workspaceId)) {
      throw new SpendPermitRequiredError("permiso-no-valido");
    }
    if (!(await activo(scope))) throw cerrado();
    const autorizacion = await deps.getAuthorization?.(scope);
    const enConsulta = await deps.getQueryAuth?.(scope);
    let completa: ConnectorRequest = autorizacion
      ? { ...peticion, headers: { ...peticion.headers, authorization: autorizacion } }
      : peticion;
    if (enConsulta) {
      const url = new URL(completa.url);
      if (url.searchParams.has(enConsulta.name)) throw new Error(`El parámetro ${enConsulta.name} lo añade el requester; el llamador no puede pasarlo.`);
      url.searchParams.set(enConsulta.name, enConsulta.value);
      completa = { ...completa, url: url.toString() };
    }
    try {
      return await deps.transport(completa);
    } catch (error) {
      throw quitarSecreto(quitarSecreto(error, autorizacion), enConsulta?.value);
    }
  };
}
