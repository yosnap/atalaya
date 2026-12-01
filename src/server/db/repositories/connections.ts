import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { decryptCredentials, encryptCredentials } from "../../crypto/credential-cipher";
import type { Keyring } from "../../crypto/keyring";
import type { Database } from "../connection";
import { ConnectionNotFoundError, SiteNotFoundError, findPgError } from "../errors";
import { connection, type ConnectionStatus } from "../schema/core";

/** Columnas que se devuelven por defecto: nunca incluyen las credenciales, ni cifradas. */
const publicColumns = {
  id: connection.id,
  workspaceId: connection.workspaceId,
  siteId: connection.siteId,
  source: connection.source,
  status: connection.status,
  hasCredentials: connection.credentialsEncrypted,
  createdAt: connection.createdAt,
  updatedAt: connection.updatedAt,
};

export interface ConnectionSummary {
  id: string;
  workspaceId: string;
  siteId: string;
  source: string;
  status: ConnectionStatus;
  hasCredentials: boolean;
  createdAt: Date;
  updatedAt: Date;
}

type Row = Omit<ConnectionSummary, "hasCredentials"> & { hasCredentials: string | null };
const toSummary = (fila: Row): ConnectionSummary => ({ ...fila, hasCredentials: fila.hasCredentials !== null });

export function createConnectionsRepository(db: Database, workspaceId: string, keyring: () => Keyring) {
  const scope = (id: string) => and(eq(connection.workspaceId, workspaceId), eq(connection.id, id));

  return {
    async create(input: {
      siteId: string;
      source: string;
      credentials?: string;
    }): Promise<ConnectionSummary> {
      const id = randomUUID();
      const sellado = input.credentials
        ? encryptCredentials(input.credentials, { workspaceId, siteId: input.siteId, connectionId: id }, keyring())
        : null;
      try {
        const [fila] = await db
          .insert(connection)
          .values({ id, workspaceId, siteId: input.siteId, source: input.source, credentialsEncrypted: sellado })
          .returning(publicColumns);
        return toSummary(fila!);
      } catch (error) {
        // Clave foránea compuesta: la web no existe en este espacio.
        if (findPgError(error)?.code === "23503") throw new SiteNotFoundError();
        throw error;
      }
    },

    async get(id: string): Promise<ConnectionSummary | undefined> {
      const [fila] = await db.select(publicColumns).from(connection).where(scope(id));
      return fila && toSummary(fila);
    },

    async list(siteId?: string): Promise<ConnectionSummary[]> {
      const filas = await db
        .select(publicColumns)
        .from(connection)
        .where(
          siteId
            ? and(eq(connection.workspaceId, workspaceId), eq(connection.siteId, siteId))
            : eq(connection.workspaceId, workspaceId),
        )
        .orderBy(asc(connection.createdAt));
      return filas.map(toSummary);
    },

    /** Descifra las credenciales de una conexión de este espacio. Solo la llaman los conectores. */
    async readCredentials(id: string): Promise<string | undefined> {
      const [fila] = await db
        .select({ siteId: connection.siteId, sellado: connection.credentialsEncrypted })
        .from(connection)
        .where(scope(id));
      if (!fila) throw new ConnectionNotFoundError();
      if (!fila.sellado) return undefined;
      return decryptCredentials(fila.sellado, { workspaceId, siteId: fila.siteId, connectionId: id }, keyring());
    },

    async replaceCredentials(id: string, credentials: string): Promise<void> {
      const [fila] = await db.select({ siteId: connection.siteId }).from(connection).where(scope(id));
      if (!fila) throw new ConnectionNotFoundError();
      const sellado = encryptCredentials(credentials, { workspaceId, siteId: fila.siteId, connectionId: id }, keyring());
      await db.update(connection).set({ credentialsEncrypted: sellado }).where(scope(id));
    },

    async setStatus(id: string, status: ConnectionStatus): Promise<void> {
      const filas = await db.update(connection).set({ status }).where(scope(id)).returning({ id: connection.id });
      if (filas.length === 0) throw new ConnectionNotFoundError();
    },

    async remove(id: string): Promise<boolean> {
      const filas = await db.delete(connection).where(scope(id)).returning({ id: connection.id });
      return filas.length > 0;
    },
  };
}
