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
