import { eq, isNotNull } from "drizzle-orm";
import { reencryptCredentials } from "../crypto/credential-cipher";
import type { Keyring } from "../crypto/keyring";
import type { Database } from "./connection";
import { connection } from "./schema/core";

export interface ReencryptResult {
  total: number;
  updated: number;
}

/**
 * Vuelve a cifrar con la clave maestra activa todas las credenciales guardadas con una
 * versión anterior. Es idempotente: las que ya usan la clave activa no se tocan. Se ejecuta
 * con el rol propietario, porque recorre todos los espacios.
 */
export async function reencryptAll(db: Database, keyring: Keyring): Promise<ReencryptResult> {
  const filas = await db
    .select({
      id: connection.id,
      workspaceId: connection.workspaceId,
      siteId: connection.siteId,
      sellado: connection.credentialsEncrypted,
    })
    .from(connection)
    .where(isNotNull(connection.credentialsEncrypted));

  let updated = 0;
  for (const fila of filas) {
    const contexto = { workspaceId: fila.workspaceId, siteId: fila.siteId, connectionId: fila.id };
    let nuevo: string;
    try {
      nuevo = reencryptCredentials(fila.sellado!, contexto, keyring);
    } catch (error) {
      // Se nombra la conexión, nunca su contenido.
      throw new Error(`No se pudo re-cifrar la conexión ${fila.id}: ${(error as Error).message}`, { cause: error });
    }
    if (nuevo !== fila.sellado) {
      await db.update(connection).set({ credentialsEncrypted: nuevo }).where(eq(connection.id, fila.id));
      updated += 1;
    }
  }
  return { total: filas.length, updated };
}
