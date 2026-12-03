import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getEnv } from "../env";
import { getLogger } from "../logger";
import * as schema from "./schema";

/**
 * Conexión a la base de datos. Este módulo es privado de la capa de acceso: una regla
 * de lint impide importarlo desde fuera de `src/server/db/`.
 *
 * Cada rol de base de datos tiene su propia conexión y permisos mínimos:
 * - `web`: lo que usan la web, la API y el MCP.
 * - `worker`: lo que usa el trabajador.
 * - `owner`: propietario del esquema; solo para migrar y re-cifrar, nunca en tiempo de ejecución.
 */
export type DbRole = "web" | "worker" | "owner";
export type Database = NodePgDatabase<typeof schema>;

const NOMBRE_VARIABLE: Record<DbRole, string> = {
  web: "DATABASE_URL",
  worker: "DATABASE_WORKER_URL",
  owner: "DATABASE_OWNER_URL",
};

const conexiones = new Map<DbRole, { pool: Pool; db: Database }>();

/** URL del rol; falla nombrando la variable (nunca su valor) si no está definida. */
export function connectionUrl(rol: DbRole): string {
  const env = getEnv();
  const url = { web: env.DATABASE_URL, worker: env.DATABASE_WORKER_URL, owner: env.DATABASE_OWNER_URL }[rol];
  if (!url) throw new Error(`Falta la variable ${NOMBRE_VARIABLE[rol]} para conectar con el rol ${rol}.`);
  return url;
}

/**
 * Conexiones por rol. En producción y en el trabajador son 10; las pruebas lo bajan con `DATABASE_POOL_MAX`, porque
 * Postgres admite 100 conexiones y la suite, entre procesos y roles, puede agotarlas (era la causa de un fallo
 * intermitente al recoger solicitudes de lectura).
 */
const CONEXIONES_POR_ROL = (() => {
  const valor = Number(process.env.DATABASE_POOL_MAX ?? 10);
  return Number.isFinite(valor) && valor >= 1 ? Math.min(50, Math.floor(valor)) : 10;
})();

export function openPool(url: string): Pool {
  const pool = new Pool({ connectionString: url, max: CONEXIONES_POR_ROL });
  // Un error de un cliente inactivo no debe tumbar el proceso; se registra sin la URL.
  pool.on("error", (error) => getLogger().error({ err: error }, "Error en una conexión inactiva de Postgres"));
  return pool;
}

export function getDatabase(rol: DbRole = "web"): Database {
  let conexion = conexiones.get(rol);
  if (!conexion) {
    const pool = openPool(connectionUrl(rol));
    conexion = { pool, db: drizzle(pool, { schema }) };
    conexiones.set(rol, conexion);
  }
  return conexion.db;
}

export function withSchema(pool: Pool): Database {
  return drizzle(pool, { schema });
}

/** Cierra las conexiones abiertas (apagado limpio y pruebas). */
export async function closeDatabases(): Promise<void> {
  const abiertas = [...conexiones.values()];
  conexiones.clear();
  await Promise.all(abiertas.map(({ pool }) => pool.end()));
}
