import { randomInt } from "node:crypto";
import type { Logger } from "pino";
import type { Scope } from "../../../shared/scopes";
import { issueApiKey } from "../../auth/api-keys";
import { captureLogger, seedMember } from "../../auth/test/helpers";
import { forWorkspace } from "../../db";
import { webDb } from "../../db/test/helpers";
import { createRateLimiter } from "../../http/rate-limiter";
import type { TransportConfig } from "../../http/request-context";
import { handleApiRequest, type ApiDeps } from "../handler";

export const SECURE_ORIGIN = "https://atalaya.test";

/** Política de prueba: un proxy de confianza (10.0.0.0/8), un origen permitido y un cuerpo máximo de 2 KB. */
export const testConfig = (cambios: Partial<TransportConfig> = {}): TransportConfig => ({
  trustedProxies: ["10.0.0.0/8"],
  trustedOrigins: [SECURE_ORIGIN],
  production: false,
  maxBodyBytes: 2048,
  ...cambios,
});

/** Reloj simulado: empieza al inicio de una hora y solo avanza cuando la prueba lo manda. */
export function createClock() {
  let ahora = Math.floor(Date.now() / 3_600_000) * 3_600_000;
  return {
    now: () => new Date(ahora),
    advance: (segundos: number) => {
      ahora += segundos * 1000;
    },
  };
}

/** IP pública única por llamada, para que los contadores de una prueba no toquen los de otra. */
export const uniqueIp = (): string => `198.${18 + randomInt(2)}.${randomInt(256)}.${1 + randomInt(254)}`;

export function buildApiDeps(cambios: Partial<Omit<ApiDeps, "config">> & { config?: Partial<TransportConfig> } = {}) {
  const reloj = createClock();
  const { logger, lines } = captureLogger();
  const db = webDb();
  const { config, ...resto } = cambios;
  const deps: ApiDeps = {
    db,
    config: testConfig(config),
    limiter: createRateLimiter({ db, logger, now: reloj.now }),
    getData: (workspaceId) => forWorkspace(db, workspaceId),
    logger: logger as Logger,
    now: reloj.now,
    ...resto,
  };
  return { deps, clock: reloj, lines };
}

/** Espacio con un propietario y una clave con los alcances indicados. */
export async function seedSpace(scopes: Scope[] = ["lectura", "escritura:nucleo"], workspaceId?: string) {
  const { userId, workspaceId: espacio } = await seedMember("owner", workspaceId);
  const data = forWorkspace(webDb(), espacio);
  const emitida = await issueApiKey(data, userId, { name: "Clave de prueba", scopes });
  return { userId, workspaceId: espacio, data, key: emitida.key, keyId: emitida.id };
}

interface RequestOptions {
  method?: string;
  key?: string;
  headers?: Record<string, string>;
  body?: unknown;
  /** Texto en bruto en lugar de JSON. */
  rawBody?: BodyInit;
  secure?: boolean;
}

export function apiRequest(path: string, opciones: RequestOptions = {}): Request {
  const cabeceras: Record<string, string> = { ...opciones.headers };
  if (opciones.key) cabeceras.authorization = `Bearer ${opciones.key}`;
  let cuerpo: BodyInit | undefined = opciones.rawBody;
  if (opciones.body !== undefined) {
    cuerpo = JSON.stringify(opciones.body);
    cabeceras["content-type"] ??= "application/json";
  }
  const base = opciones.secure === false ? "http://localhost:3060" : SECURE_ORIGIN;
  return new Request(`${base}${path}`, { method: opciones.method ?? "GET", headers: cabeceras, body: cuerpo });
}

/** Lanza la petición contra el despachador como si llegara desde `peer` (por defecto, una IP pública nueva). */
export function callApi(deps: ApiDeps, peticion: Request, peer: string = uniqueIp()): Promise<Response> {
  return handleApiRequest(peticion, deps, peer);
}

// Las respuestas se inspeccionan campo a campo en las pruebas.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function json(respuesta: Response): Promise<any> {
  return respuesta.json();
}
