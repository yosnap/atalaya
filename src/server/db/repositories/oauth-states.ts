import { randomUUID } from "node:crypto";
import { and, eq, gt, isNotNull, isNull, lt, or } from "drizzle-orm";
import { decryptCredentials, encryptCredentials } from "../../crypto/credential-cipher";
import type { Keyring } from "../../crypto/keyring";
import type { Database } from "../connection";
import { oauthState } from "../schema/analytics";

export type OauthStateRejection = "desconocido" | "usado" | "caducado" | "ajeno";

export type ConsumedOauthState = { ok: true; codeVerifier: string; returnTo: string } | { ok: false; reason: OauthStateRejection };

/** Flujos OAuth en curso de un espacio: de un solo uso, con caducidad y ligados al usuario que los inició. */
export function createOauthStatesRepository(db: Database, workspaceId: string, keyring: () => Keyring) {
  return {
    /** Guarda la huella del `state` y el verificador PKCE cifrado con contexto propio. */
    async create(input: { stateHash: string; userId: string; codeVerifier: string; returnTo: string; expiresAt: Date }): Promise<void> {
      const id = randomUUID();
      const sellado = encryptCredentials(input.codeVerifier, { tipo: "oauth", workspaceId, stateId: id }, keyring());
      await db.insert(oauthState).values({
        id,
        stateHash: input.stateHash,
        workspaceId,
        userId: input.userId,
        codeVerifierEncrypted: sellado,
        returnTo: input.returnTo,
        expiresAt: input.expiresAt,
      });
    },

    /** Borra los flujos ya usados o caducados hace más de un día (el margen deja ver «caducado» en el callback). Devuelve cuántos. */
    async purgeStale(now: Date = new Date()): Promise<number> {
      const limite = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const filas = await db
        .delete(oauthState)
        .where(and(eq(oauthState.workspaceId, workspaceId), or(isNotNull(oauthState.usedAt), lt(oauthState.expiresAt, limite))))
        .returning({ id: oauthState.id });
      return filas.length;
    },

    /**
     * Marca el `state` como usado y devuelve su verificador en una sola sentencia: dos callbacks
     * simultáneos no pueden consumirlo a la vez. Un `state` de otro espacio o usuario no se consume.
     */
    async consume(input: { stateHash: string; userId: string; now?: Date }): Promise<ConsumedOauthState> {
      const ahora = input.now ?? new Date();
      const [fila] = await db
        .update(oauthState)
        .set({ usedAt: ahora })
        .where(
          and(
            eq(oauthState.stateHash, input.stateHash),
            eq(oauthState.workspaceId, workspaceId),
            eq(oauthState.userId, input.userId),
            isNull(oauthState.usedAt),
            gt(oauthState.expiresAt, ahora),
          ),
        )
        .returning({ id: oauthState.id, sellado: oauthState.codeVerifierEncrypted, returnTo: oauthState.returnTo });
      if (fila) {
        const codeVerifier = decryptCredentials(fila.sellado, { tipo: "oauth", workspaceId, stateId: fila.id }, keyring());
        return { ok: true, codeVerifier, returnTo: fila.returnTo };
      }

      const [existente] = await db
        .select({ workspaceId: oauthState.workspaceId, userId: oauthState.userId, usedAt: oauthState.usedAt, expiresAt: oauthState.expiresAt })
        .from(oauthState)
        .where(eq(oauthState.stateHash, input.stateHash));
      if (!existente) return { ok: false, reason: "desconocido" };
      if (existente.workspaceId !== workspaceId || existente.userId !== input.userId) return { ok: false, reason: "ajeno" };
      if (existente.usedAt) return { ok: false, reason: "usado" };
      return { ok: false, reason: "caducado" };
    },
  };
}
