import { connectionUrl, getDatabase, type Database } from "./connection";

/**
 * Base de datos con el rol de permisos mínimos del trabajador (`DATABASE_WORKER_URL`). Solo la
 * usa el proceso trabajador; la web nunca la abre.
 */
export function getWorkerDatabase(): Database {
  return getDatabase("worker");
}

/** URL del rol del trabajador, para el cliente de pg-boss (que abre su propia conexión). */
export const getWorkerConnectionUrl = (): string => connectionUrl("worker");
