import { randomUUID } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { PROVIDERS, type Provider, type ProviderAccountStatus } from "../../../shared/connection-sources";
import { decryptCredentials, encryptCredentials } from "../../crypto/credential-cipher";
import type { Keyring } from "../../crypto/keyring";
import type { Database } from "../connection";
import { ProviderAccountNotFoundError } from "../errors";
import { providerAccount } from "../schema/accounts";

/** Columnas que se devuelven por defecto: nunca incluyen las credenciales, ni cifradas. */
const publicColumns = {
  id: providerAccount.id,
  workspaceId: providerAccount.workspaceId,
  provider: providerAccount.provider,
  label: providerAccount.label,
  status: providerAccount.status,
  enabled: providerAccount.enabled,
  scopesGranted: providerAccount.scopesGranted,
  accountEmail: providerAccount.accountEmail,
  externalId: providerAccount.externalId,
  tokenExpiresAt: providerAccount.tokenExpiresAt,
  createdBy: providerAccount.createdBy,
  hasCredentials: sql<boolean>`${providerAccount.credentialsEncrypted} is not null`,
  createdAt: providerAccount.createdAt,
  updatedAt: providerAccount.updatedAt,
};

export interface ProviderAccountSummary {
  id: string;
  workspaceId: string;
  provider: Provider;
  label: string;
  status: ProviderAccountStatus;
  enabled: boolean;
  scopesGranted: string[];
  accountEmail: string | null;
  /** Identificador estable en el proveedor; nulo si no se conoce. */
  externalId: string | null;
  /** Caducidad del token de acceso; nula si no caduca o no se conoce. */
  tokenExpiresAt: Date | null;
  createdBy: string | null;
  hasCredentials: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const entrada = z.strictObject({
  provider: z.enum(PROVIDERS),
  label: z.string().trim().min(1).max(200),
  scopesGranted: z.array(z.string().min(1).max(300)).max(50).optional(),
  accountEmail: z.string().trim().max(320).optional(),
  externalId: z.string().trim().min(1).max(200).optional(),
  tokenExpiresAt: z.date().nullable().optional(),
  createdBy: z.string().min(1).optional(),
});

export function createProviderAccountsRepository(db: Database, workspaceId: string, keyring: () => Keyring) {
  const scope = (id: string) => and(eq(providerAccount.workspaceId, workspaceId), eq(providerAccount.id, id));

  return {
    async create(input: z.input<typeof entrada> & { credentials?: string }): Promise<ProviderAccountSummary> {
      const { credentials, ...datos } = input;
      const valido = entrada.parse(datos);
      const id = randomUUID();
      const sellado = credentials ? encryptCredentials(credentials, { tipo: "cuenta", workspaceId, accountId: id }, keyring()) : null;
      const [fila] = await db
        .insert(providerAccount)
        .values({ id, workspaceId, ...valido, credentialsEncrypted: sellado })
        .returning(publicColumns);
      return fila as ProviderAccountSummary;
    },

    /** Cuenta del proveedor con ese identificador estable; nunca se identifica por la etiqueta, que edita el usuario. */
    async findByExternalId(provider: Provider, externalId: string): Promise<ProviderAccountSummary | undefined> {
      const [fila] = await db
        .select(publicColumns)
        .from(providerAccount)
        .where(and(eq(providerAccount.workspaceId, workspaceId), eq(providerAccount.provider, provider), eq(providerAccount.externalId, externalId)));
      return fila as ProviderAccountSummary | undefined;
    },

    async get(id: string): Promise<ProviderAccountSummary | undefined> {
      const [fila] = await db.select(publicColumns).from(providerAccount).where(scope(id));
      return fila as ProviderAccountSummary | undefined;
    },

    async list(provider?: Provider): Promise<ProviderAccountSummary[]> {
      const filas = await db
        .select(publicColumns)
        .from(providerAccount)
        .where(
          provider
            ? and(eq(providerAccount.workspaceId, workspaceId), eq(providerAccount.provider, provider))
            : eq(providerAccount.workspaceId, workspaceId),
        )
        .orderBy(asc(providerAccount.createdAt));
      return filas as ProviderAccountSummary[];
    },

    /** Descifra las credenciales de una cuenta de este espacio. Solo las llaman los conectores. */
    async readCredentials(id: string): Promise<string | undefined> {
      const [fila] = await db.select({ sellado: providerAccount.credentialsEncrypted }).from(providerAccount).where(scope(id));
      if (!fila) throw new ProviderAccountNotFoundError();
      if (!fila.sellado) return undefined;
      return decryptCredentials(fila.sellado, { tipo: "cuenta", workspaceId, accountId: id }, keyring());
    },

    async replaceCredentials(id: string, credentials: string): Promise<void> {
      const sellado = encryptCredentials(credentials, { tipo: "cuenta", workspaceId, accountId: id }, keyring());
      const filas = await db
        .update(providerAccount)
        .set({ credentialsEncrypted: sellado })
        .where(scope(id))
        .returning({ id: providerAccount.id });
      if (filas.length === 0) throw new ProviderAccountNotFoundError();
    },

    /** Vuelve a dejar la cuenta activa con los alcances concedidos; las credenciales solo cambian si llegan nuevas. */
    async reconnect(id: string, datos: { credentials?: string; scopesGranted: string[]; accountEmail?: string; tokenExpiresAt?: Date | null }): Promise<void> {
      const cambios: Partial<typeof providerAccount.$inferInsert> = { status: "activa", scopesGranted: datos.scopesGranted };
      if (datos.accountEmail !== undefined) cambios.accountEmail = datos.accountEmail;
      if (datos.tokenExpiresAt !== undefined) cambios.tokenExpiresAt = datos.tokenExpiresAt;
      if (datos.credentials) {
        cambios.credentialsEncrypted = encryptCredentials(datos.credentials, { tipo: "cuenta", workspaceId, accountId: id }, keyring());
      }
      const filas = await db.update(providerAccount).set(cambios).where(scope(id)).returning({ id: providerAccount.id });
      if (filas.length === 0) throw new ProviderAccountNotFoundError();
    },

    /** Cuenta revocada: se descartan las credenciales y se conserva todo lo demás (métricas incluidas). */
    async markRevoked(id: string): Promise<void> {
      const filas = await db
        .update(providerAccount)
        .set({ status: "revocada", credentialsEncrypted: null })
        .where(scope(id))
        .returning({ id: providerAccount.id });
      if (filas.length === 0) throw new ProviderAccountNotFoundError();
    },

    /**
     * Pasa una cuenta activa a `error` (por ejemplo, `invalid_grant`). Solo actúa sobre una cuenta
     * `activa`: dos trabajos simultáneos no se pisan y una cuenta revocada o ya en error no cambia.
     * Devuelve si esta llamada hizo el cambio.
     */
    async markErrorIfActive(id: string): Promise<boolean> {
      const filas = await db
        .update(providerAccount)
        .set({ status: "error" })
        .where(and(scope(id), eq(providerAccount.status, "activa")))
        .returning({ id: providerAccount.id });
      return filas.length > 0;
    },

    async setTokenExpiry(id: string, tokenExpiresAt: Date | null): Promise<void> {
      const filas = await db.update(providerAccount).set({ tokenExpiresAt }).where(scope(id)).returning({ id: providerAccount.id });
      if (filas.length === 0) throw new ProviderAccountNotFoundError();
    },

    async setStatus(id: string, status: ProviderAccountStatus): Promise<void> {
      const filas = await db.update(providerAccount).set({ status }).where(scope(id)).returning({ id: providerAccount.id });
      if (filas.length === 0) throw new ProviderAccountNotFoundError();
    },

    async setEnabled(id: string, enabled: boolean): Promise<void> {
      const filas = await db.update(providerAccount).set({ enabled }).where(scope(id)).returning({ id: providerAccount.id });
      if (filas.length === 0) throw new ProviderAccountNotFoundError();
    },
  };
}
