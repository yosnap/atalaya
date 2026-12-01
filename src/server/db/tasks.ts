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

/**
 * El rol propietario no puede ser el del servicio web ni el del trabajador: tendrían permisos de
 * esquema completos y los límites de mínimo privilegio no valdrían nada.
 */
export function assertDistinctFromOwner(propietario: string, roles: { web: string; worker: string }): void {
  for (const [servicio, nombre] of Object.entries(roles)) {
    if (nombre === propietario) {
      throw new Error(
        `El rol «${nombre}» de ${servicio === "web" ? "DATABASE_WEB_URL" : "DATABASE_WORKER_URL"} es el mismo que el propietario de DATABASE_OWNER_URL. ` +
          "Usa tres roles distintos: el propietario solo migra y los otros dos tienen permisos mínimos.",
      );
    }
  }
}

/** Migra la base indicada por `DATABASE_OWNER_URL` y deja los permisos de los roles web y trabajador. */
export async function migrateFromEnv(): Promise<void> {
  const log = getLogger();
  const propietario = credentialsFromUrl(connectionUrl("owner"));
  const web = credentialsFromUrl(connectionUrl("web"));
  const worker = credentialsFromUrl(connectionUrl("worker"));
  assertDistinctFromOwner(propietario.name, { web: web.name, worker: worker.name });
  const owner = openPool(connectionUrl("owner"));
  try {
    await runMigrations(
      owner,
      { web, worker },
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
