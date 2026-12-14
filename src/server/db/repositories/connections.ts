import { randomUUID } from "node:crypto";
import { and, asc, eq, or, sql } from "drizzle-orm";
import { decryptCredentials, encryptCredentials } from "../../crypto/credential-cipher";
import type { Keyring } from "../../crypto/keyring";
import type { Database } from "../connection";
import { connectionSourceSchema } from "../../../shared/connection-sources";
import {
  ConnectionNotFoundError,
  ConnectionSourceTakenError,
  ProviderAccountNotFoundError,
  SiteNotFoundError,
  findPgError,
} from "../errors";
import { connection, siteModule, type ConnectionStatus } from "../schema/core";
import { MODULE_SOURCES } from "../../../shared/modules";

/** Columnas que se devuelven por defecto: nunca incluyen las credenciales, ni cifradas. */
const publicColumns = {
  id: connection.id,
  workspaceId: connection.workspaceId,
  siteId: connection.siteId,
  source: connection.source,
  status: connection.status,
  providerAccountId: connection.providerAccountId,
  resourceId: connection.resourceId,
  resourceLabel: connection.resourceLabel,
  resourceMeta: connection.resourceMeta,
  dayBasis: connection.dayBasis,
  lastOkAt: connection.lastOkAt,
  lastErrorCode: connection.lastErrorCode,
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
  providerAccountId: string | null;
  resourceId: string | null;
  resourceLabel: string | null;
  resourceMeta: Record<string, unknown>;
  dayBasis: string | null;
  lastOkAt: Date | null;
  lastErrorCode: string | null;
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
      providerAccountId?: string;
      resourceId?: string;
      resourceLabel?: string;
      resourceMeta?: Record<string, unknown>;
      dayBasis?: string;
    }): Promise<ConnectionSummary> {
      // Lista cerrada de fuentes: lo que no está en ella no se guarda.
      const source = connectionSourceSchema.parse(input.source);
      const id = randomUUID();
      const sellado = input.credentials
        ? encryptCredentials(input.credentials, { tipo: "conexion", workspaceId, siteId: input.siteId, connectionId: id }, keyring())
        : null;
      try {
        const [fila] = await db
          .insert(connection)
          .values({
            id,
            workspaceId,
            siteId: input.siteId,
            source,
            providerAccountId: input.providerAccountId,
            resourceId: input.resourceId,
            resourceLabel: input.resourceLabel,
            resourceMeta: input.resourceMeta,
            dayBasis: input.dayBasis,
            credentialsEncrypted: sellado,
          })
          .returning(publicColumns);
        return toSummary(fila!);
      } catch (error) {
        const fallo = findPgError(error);
        // Claves foráneas compuestas: la web o la cuenta no existen en este espacio.
        if (fallo?.code === "23503") {
          throw fallo.constraint === "connection_provider_account_fk" ? new ProviderAccountNotFoundError() : new SiteNotFoundError();
        }
        if (fallo?.code === "23505" && fallo.constraint === "connection_site_source_uq") throw new ConnectionSourceTakenError(source);
        throw error;
      }
    },

    /**
     * Enlaza (o reenlaza) la fuente de una web con un recurso de una cuenta: crea la conexión o actualiza la
     * que ya tiene esa web y fuente, y la deja `active` sin error previo. Conserva las métricas ya leídas.
     */
    async link(input: {
      siteId: string;
      source: string;
      providerAccountId: string;
      resourceId: string;
      resourceLabel: string;
      resourceMeta: Record<string, unknown>;
      dayBasis: string | null;
    }): Promise<ConnectionSummary> {
      const source = connectionSourceSchema.parse(input.source);
      const datos = {
        providerAccountId: input.providerAccountId,
        resourceId: input.resourceId,
        resourceLabel: input.resourceLabel,
        resourceMeta: input.resourceMeta,
        dayBasis: input.dayBasis,
        status: "active" as const,
        lastErrorCode: null,
      };
      try {
        const [fila] = await db
          .insert(connection)
          .values({ workspaceId, siteId: input.siteId, source, ...datos })
          .onConflictDoUpdate({
            target: [connection.siteId, connection.source],
            set: datos,
            // Una web de otro espacio nunca se toca: sin fila devuelta, la web no existe aquí.
            setWhere: eq(connection.workspaceId, workspaceId),
          })
          .returning(publicColumns);
        if (!fila) throw new SiteNotFoundError();
        return toSummary(fila);
      } catch (error) {
        const fallo = findPgError(error);
        if (fallo?.code === "23503") {
          throw fallo.constraint === "connection_provider_account_fk" ? new ProviderAccountNotFoundError() : new SiteNotFoundError();
        }
        throw error;
      }
    },

    /**
     * Enlaza (o reenlaza) una fuente que lleva su propio token (Cloudflare): el token se cifra con el contexto de la
     * conexión y la deja `active` sin error previo. Conserva las métricas ya leídas.
     */
    async linkWithCredentials(input: {
      siteId: string;
      source: string;
      credentials: string;
      resourceId: string;
      resourceLabel: string;
      resourceMeta: Record<string, unknown>;
      dayBasis: string;
    }): Promise<ConnectionSummary> {
      const source = connectionSourceSchema.parse(input.source);
      const reenlazar = async (): Promise<ConnectionSummary | undefined> => {
        const [existente] = await db
          .select({ id: connection.id, siteId: connection.siteId })
          .from(connection)
          .where(and(eq(connection.workspaceId, workspaceId), eq(connection.siteId, input.siteId), eq(connection.source, source)));
        if (!existente) return undefined;
        const sellado = encryptCredentials(input.credentials, { tipo: "conexion", workspaceId, siteId: existente.siteId, connectionId: existente.id }, keyring());
        // Una sola sentencia: el token nuevo y el recurso nuevo se guardan juntos o no se guarda ninguno.
        await db
          .update(connection)
          .set({ credentialsEncrypted: sellado, providerAccountId: null, resourceId: input.resourceId, resourceLabel: input.resourceLabel, resourceMeta: input.resourceMeta, dayBasis: input.dayBasis, status: "active", lastErrorCode: null })
          .where(scope(existente.id));
        return (await this.get(existente.id))!;
      };
      const reenlazada = await reenlazar();
      if (reenlazada) return reenlazada;
      try {
        const creada = await this.create({ ...input, source });
        await db.update(connection).set({ status: "active" }).where(scope(creada.id));
        return (await this.get(creada.id))!;
      } catch (error) {
        // Otro enlace simultáneo de la misma web y fuente ganó la carrera: se reenlaza sobre la conexión que creó.
        if (error instanceof ConnectionSourceTakenError) {
          const tras = await reenlazar();
          if (tras) return tras;
        }
        throw error;
      }
    },

    /** Revoca la conexión y descarta su token propio en una sola sentencia (al desvincularla); conserva todo lo demás. */
    async revokeAndClearCredentials(id: string): Promise<void> {
      const filas = await db.update(connection).set({ status: "revoked", credentialsEncrypted: null }).where(scope(id)).returning({ id: connection.id });
      if (filas.length === 0) throw new ConnectionNotFoundError();
    },

    /** Descarta el token propio de la conexión (al desvincularla); conserva todo lo demás. */
    async clearCredentials(id: string): Promise<void> {
      const filas = await db.update(connection).set({ credentialsEncrypted: null }).where(scope(id)).returning({ id: connection.id });
      if (filas.length === 0) throw new ConnectionNotFoundError();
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

    /**
     * Si hay al menos una conexión activa que el trabajador debe leer: su módulo está encendido en la web (GTM no
     * pertenece a ningún módulo y cuenta siempre). Consulta acotada: una sola fila, sin cargar el listado.
     */
    async hayFuenteQueLeer(): Promise<boolean> {
      const porModulo = Object.entries(MODULE_SOURCES).map(([fuente, modulo]) =>
        and(
          eq(connection.source, fuente as keyof typeof MODULE_SOURCES),
          sql`exists (select 1 from ${siteModule} where ${siteModule.siteId} = ${connection.siteId} and ${siteModule.workspaceId} = ${connection.workspaceId} and ${siteModule.module} = ${modulo} and ${siteModule.enabled} = true)`,
        ),
      );
      const [fila] = await db
        .select({ id: connection.id })
        .from(connection)
        .where(and(eq(connection.workspaceId, workspaceId), eq(connection.status, "active"), or(eq(connection.source, "gtm"), ...porModulo)))
        .limit(1);
      return fila !== undefined;
    },

    /** Descifra las credenciales de una conexión de este espacio. Solo la llaman los conectores. */
    async readCredentials(id: string): Promise<string | undefined> {
      const [fila] = await db
        .select({ siteId: connection.siteId, sellado: connection.credentialsEncrypted })
        .from(connection)
        .where(scope(id));
      if (!fila) throw new ConnectionNotFoundError();
      if (!fila.sellado) return undefined;
      return decryptCredentials(fila.sellado, { tipo: "conexion", workspaceId, siteId: fila.siteId, connectionId: id }, keyring());
    },

    async replaceCredentials(id: string, credentials: string): Promise<void> {
      const [fila] = await db.select({ siteId: connection.siteId }).from(connection).where(scope(id));
      if (!fila) throw new ConnectionNotFoundError();
      const sellado = encryptCredentials(credentials, { tipo: "conexion", workspaceId, siteId: fila.siteId, connectionId: id }, keyring());
      await db.update(connection).set({ credentialsEncrypted: sellado }).where(scope(id));
    },

    /**
     * Resultado de la última lectura. Una lectura correcta anota la fecha y limpia el código; un fallo
     * guarda su código y, solo si es de autorización, deja la conexión en `error`.
     */
    async recordReadResult(id: string, resultado: { ok: true } | { ok: false; errorCode: string; authFailure: boolean }): Promise<void> {
      const cambios = resultado.ok
        ? { lastOkAt: new Date(), lastErrorCode: null }
        : { lastErrorCode: resultado.errorCode, ...(resultado.authFailure ? { status: "error" as const } : {}) };
      const filas = await db.update(connection).set(cambios).where(scope(id)).returning({ id: connection.id });
      if (filas.length === 0) throw new ConnectionNotFoundError();
    },

    /**
     * Cambia el estado de las conexiones que cuelgan de una cuenta. `desde` limita el cambio a las que
     * están en ese estado (una conexión revocada a mano no vuelve a `error`). Devuelve cuántas cambió.
     */
    async setStatusByAccount(accountId: string, status: ConnectionStatus, opciones: { desde?: ConnectionStatus; errorCode?: string } = {}): Promise<number> {
      const filtro = [eq(connection.workspaceId, workspaceId), eq(connection.providerAccountId, accountId)];
      if (opciones.desde) filtro.push(eq(connection.status, opciones.desde));
      const filas = await db
        .update(connection)
        .set({ status, ...(opciones.errorCode ? { lastErrorCode: opciones.errorCode } : {}) })
        .where(and(...filtro))
        .returning({ id: connection.id });
      return filas.length;
    },

    async setStatus(id: string, status: ConnectionStatus): Promise<void> {
      const filas = await db.update(connection).set({ status }).where(scope(id)).returning({ id: connection.id });
      if (filas.length === 0) throw new ConnectionNotFoundError();
    },
  };
}
