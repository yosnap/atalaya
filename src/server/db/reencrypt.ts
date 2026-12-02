import { eq, isNotNull } from "drizzle-orm";
import { reencryptCredentials, type CredentialContext } from "../crypto/credential-cipher";
import type { Keyring } from "../crypto/keyring";
import type { Database } from "./connection";
import { providerAccount } from "./schema/accounts";
import { oauthState } from "./schema/analytics";
import { connection } from "./schema/core";

export interface ReencryptResult {
  total: number;
  updated: number;
}

/** Re-cifra un valor; si falla, nombra la fila (nunca su contenido). */
function reencrypt(sellado: string, contexto: CredentialContext, keyring: Keyring, descripcion: string): string {
  try {
    return reencryptCredentials(sellado, contexto, keyring);
  } catch (error) {
    throw new Error(`No se pudo re-cifrar ${descripcion}: ${(error as Error).message}`, { cause: error });
  }
}

/**
 * Vuelve a cifrar con la clave maestra activa todas las credenciales guardadas con una
 * versión anterior, en conexiones, cuentas de proveedor y verificadores de OAuth en curso. Es idempotente: las que ya usan la
 * clave activa no se tocan. Se ejecuta con el rol propietario, porque recorre todos los espacios.
 */
export async function reencryptAll(db: Database, keyring: Keyring): Promise<ReencryptResult> {
  const conexiones = await db
    .select({
      id: connection.id,
      workspaceId: connection.workspaceId,
      siteId: connection.siteId,
      sellado: connection.credentialsEncrypted,
    })
    .from(connection)
    .where(isNotNull(connection.credentialsEncrypted));
  const cuentas = await db
    .select({ id: providerAccount.id, workspaceId: providerAccount.workspaceId, sellado: providerAccount.credentialsEncrypted })
    .from(providerAccount)
    .where(isNotNull(providerAccount.credentialsEncrypted));

  const estados = await db
    .select({ id: oauthState.id, workspaceId: oauthState.workspaceId, sellado: oauthState.codeVerifierEncrypted })
    .from(oauthState);

  let updated = 0;
  for (const fila of conexiones) {
    const contexto: CredentialContext = { tipo: "conexion", workspaceId: fila.workspaceId, siteId: fila.siteId, connectionId: fila.id };
    const nuevo = reencrypt(fila.sellado!, contexto, keyring, `la conexión ${fila.id}`);
    if (nuevo !== fila.sellado) {
      await db.update(connection).set({ credentialsEncrypted: nuevo }).where(eq(connection.id, fila.id));
      updated += 1;
    }
  }
  for (const fila of cuentas) {
    const contexto: CredentialContext = { tipo: "cuenta", workspaceId: fila.workspaceId, accountId: fila.id };
    const nuevo = reencrypt(fila.sellado!, contexto, keyring, `la cuenta ${fila.id}`);
    if (nuevo !== fila.sellado) {
      await db.update(providerAccount).set({ credentialsEncrypted: nuevo }).where(eq(providerAccount.id, fila.id));
      updated += 1;
    }
  }
  for (const fila of estados) {
    const contexto: CredentialContext = { tipo: "oauth", workspaceId: fila.workspaceId, stateId: fila.id };
    const nuevo = reencrypt(fila.sellado, contexto, keyring, `el flujo OAuth ${fila.id}`);
    if (nuevo !== fila.sellado) {
      await db.update(oauthState).set({ codeVerifierEncrypted: nuevo }).where(eq(oauthState.id, fila.id));
      updated += 1;
    }
  }
  return { total: conexiones.length + cuentas.length + estados.length, updated };
}
