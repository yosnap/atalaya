import { Keyring } from "../crypto/keyring";
import { getLogger } from "../logger";
import { closeDatabases, connectionUrl, openPool, withSchema } from "./connection";
import { runMigrations } from "./migrate";
import { reencryptAll, type ReencryptResult } from "./reencrypt";
import type { RoleCredentials } from "./roles";

/** Nombre y contraseña del rol salen de su URL de conexión; así hay una sola fuente de verdad. */
export function credentialsFromUrl(url: string): RoleCredentials {
  const analizada = new URL(url);
  const name = decodeURIComponent(analizada.username);
  if (!name) throw new Error("La URL de conexión de un rol no incluye el usuario.");
  return { name, password: decodeURIComponent(analizada.password) };
}

/** Migra la base indicada por `DATABASE_OWNER_URL` y deja los permisos de los roles web y trabajador. */
export async function migrateFromEnv(): Promise<void> {
  const log = getLogger();
  const owner = openPool(connectionUrl("owner"));
  try {
    await runMigrations(
      owner,
      { web: credentialsFromUrl(connectionUrl("web")), worker: credentialsFromUrl(connectionUrl("worker")) },
      (paso) => log.info({ paso }, "Migración: paso completado"),
    );
  } finally {
    await owner.end();
  }
}

/** Re-cifra con la clave maestra activa las credenciales guardadas con claves anteriores. */
export async function reencryptFromEnv(): Promise<ReencryptResult> {
  const owner = openPool(connectionUrl("owner"));
  try {
    return await reencryptAll(withSchema(owner), Keyring.fromEnv());
  } finally {
    await owner.end();
    await closeDatabases();
  }
}
