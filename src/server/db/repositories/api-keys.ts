import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import type { Scope } from "../../../shared/scopes";
import type { Database } from "../connection";
import { member } from "../schema/auth";
import { workspaceApiKey } from "../schema/access";

/** Datos públicos de una clave: nunca incluyen el hash. */
export interface ApiKeySummary {
  id: string;
  workspaceId: string;
  name: string;
  prefix: string;
  scopes: Scope[];
  createdBy: string | null;
  createdAt: Date;
  expiresAt: Date | null;
  revokedAt: Date | null;
  lastUsedAt: Date | null;
}

export interface NewApiKey {
  name: string;
  prefix: string;
  keyHash: string;
  scopes: Scope[];
  createdBy: string;
  expiresAt?: Date | null;
}

const publicColumns = {
  id: workspaceApiKey.id,
  workspaceId: workspaceApiKey.workspaceId,
  name: workspaceApiKey.name,
  prefix: workspaceApiKey.prefix,
  scopes: workspaceApiKey.scopes,
  createdBy: workspaceApiKey.createdBy,
  createdAt: workspaceApiKey.createdAt,
  expiresAt: workspaceApiKey.expiresAt,
  revokedAt: workspaceApiKey.revokedAt,
  lastUsedAt: workspaceApiKey.lastUsedAt,
};

/** Claves y miembros de un espacio. Toda consulta filtra por el espacio de trabajo. */
export function createApiKeysRepository(db: Database, workspaceId: string) {
  return {
    /** Rol del usuario en este espacio, o `null` si no es miembro. */
    async roleOf(userId: string): Promise<string | null> {
      const [fila] = await db
        .select({ role: member.role })
        .from(member)
        .where(and(eq(member.organizationId, workspaceId), eq(member.userId, userId)));
      return fila?.role ?? null;
    },

    async create(datos: NewApiKey): Promise<ApiKeySummary> {
      const [fila] = await db
        .insert(workspaceApiKey)
        .values({
          id: randomUUID(),
          workspaceId,
          name: datos.name,
          prefix: datos.prefix,
          keyHash: datos.keyHash,
          scopes: datos.scopes,
          createdBy: datos.createdBy,
          expiresAt: datos.expiresAt ?? null,
        })
        .returning(publicColumns);
      return fila as ApiKeySummary;
    },

    async list(): Promise<ApiKeySummary[]> {
      const filas = await db
        .select(publicColumns)
        .from(workspaceApiKey)
        .where(eq(workspaceApiKey.workspaceId, workspaceId))
        .orderBy(desc(workspaceApiKey.createdAt));
      return filas as ApiKeySummary[];
    },

    /** Revoca una clave del espacio. Devuelve `false` si no existe aquí o ya estaba revocada. */
    async revoke(id: string): Promise<boolean> {
      const filas = await db
        .update(workspaceApiKey)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(workspaceApiKey.workspaceId, workspaceId),
            eq(workspaceApiKey.id, id),
            isNull(workspaceApiKey.revokedAt),
          ),
        )
        .returning({ id: workspaceApiKey.id });
      return filas.length > 0;
    },
  };
}

export interface StoredApiKey extends ApiKeySummary {
  keyHash: string;
}

/**
 * Busca una clave por el hash de la clave presentada. Es la única consulta que no parte de un
 * espacio conocido: el espacio se resuelve precisamente desde la clave.
 */
export async function findApiKeyByHash(db: Database, keyHash: string): Promise<StoredApiKey | null> {
  const [fila] = await db
    .select({ ...publicColumns, keyHash: workspaceApiKey.keyHash })
    .from(workspaceApiKey)
    .where(eq(workspaceApiKey.keyHash, keyHash));
  return (fila as StoredApiKey | undefined) ?? null;
}

/** Anota el último uso como mucho una vez por minuto para no escribir en cada petición. */
export async function touchApiKey(db: Database, id: string, ahora: Date = new Date()): Promise<void> {
  const umbral = new Date(ahora.getTime() - 60_000);
  await db
    .update(workspaceApiKey)
    .set({ lastUsedAt: ahora })
    .where(
      and(
        eq(workspaceApiKey.id, id),
        or(isNull(workspaceApiKey.lastUsedAt), lt(workspaceApiKey.lastUsedAt, umbral)),
      ),
    );
}
