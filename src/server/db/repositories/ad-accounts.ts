import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { AD_ACCOUNT_STATUSES, EXTERNAL_ID_PATTERNS, boundExternalName, currencyCodeSchema, type AdAccountStatus, type AdPlatform, adPlatformSchema } from "../../../shared/campaigns";
import type { Database } from "../connection";
import { AdAccountLinkError, AdAccountNotFoundError, findPgError } from "../errors";
import { providerAccount } from "../schema/accounts";
import { adAccount } from "../schema/campaigns";
import { site } from "../schema/core";

/** Lista explícita de columnas públicas: ninguna credencial vive en esta tabla. */
const publicColumns = {
  id: adAccount.id,
  workspaceId: adAccount.workspaceId,
  providerAccountId: adAccount.providerAccountId,
  siteId: adAccount.siteId,
  platform: adAccount.platform,
  externalId: adAccount.externalId,
  loginCustomerId: adAccount.loginCustomerId,
  displayName: adAccount.displayName,
  currencyCode: adAccount.currencyCode,
  timeZone: adAccount.timeZone,
  status: adAccount.status,
  discoveredAt: adAccount.discoveredAt,
  checkedAt: adAccount.checkedAt,
};

export interface AdAccountRow {
  id: string;
  workspaceId: string;
  providerAccountId: string;
  siteId: string | null;
  platform: AdPlatform;
  externalId: string;
  loginCustomerId: string | null;
  displayName: string | null;
  currencyCode: string;
  timeZone: string;
  status: AdAccountStatus;
  discoveredAt: Date;
  checkedAt: Date | null;
}

const descubierta = z.strictObject({
  providerAccountId: z.uuid(),
  platform: adPlatformSchema,
  externalId: z.string().trim().min(1).max(64),
  loginCustomerId: z.string().regex(/^[0-9]{10}$/).optional(),
  displayName: z.string().max(2000).optional(),
  currencyCode: currencyCodeSchema,
  timeZone: z.string().trim().min(1).max(64),
});
export type AdAccountDiscovery = z.input<typeof descubierta>;

/** Cuentas publicitarias de un espacio; todo filtra por espacio de trabajo. */
export function createAdAccountsRepository(db: Database, workspaceId: string) {
  const scope = (id: string) => and(eq(adAccount.workspaceId, workspaceId), eq(adAccount.id, id));

  return {
    async list(platform?: AdPlatform): Promise<AdAccountRow[]> {
      const filas = await db
        .select(publicColumns)
        .from(adAccount)
        .where(platform ? and(eq(adAccount.workspaceId, workspaceId), eq(adAccount.platform, platform)) : eq(adAccount.workspaceId, workspaceId))
        .orderBy(asc(adAccount.discoveredAt));
      return filas as AdAccountRow[];
    },

    async get(id: string): Promise<AdAccountRow | undefined> {
      const [fila] = await db.select(publicColumns).from(adAccount).where(scope(id));
      return fila as AdAccountRow | undefined;
    },

    /** Cuenta ligada a una web en una plataforma (como mucho una). */
    async forSite(siteId: string, platform: AdPlatform): Promise<AdAccountRow | undefined> {
      const [fila] = await db
        .select(publicColumns)
        .from(adAccount)
        .where(and(eq(adAccount.workspaceId, workspaceId), eq(adAccount.siteId, siteId), eq(adAccount.platform, platform)));
      return fila as AdAccountRow | undefined;
    },

    /**
     * Guarda o actualiza una cuenta descubierta con su moneda y zona. No toca el vínculo con la web. Una cuenta
     * retirada que reaparece vuelve a `activa`.
     */
    async upsertDiscovered(entrada: AdAccountDiscovery, ahora: Date = new Date()): Promise<AdAccountRow> {
      const valida = descubierta.parse(entrada);
      if (!EXTERNAL_ID_PATTERNS[valida.platform].test(valida.externalId)) {
        throw new Error("El identificador de la cuenta no tiene el formato de la plataforma.");
      }
      const valores = {
        workspaceId,
        providerAccountId: valida.providerAccountId,
        platform: valida.platform,
        externalId: valida.externalId,
        loginCustomerId: valida.loginCustomerId ?? null,
        displayName: valida.displayName === undefined ? null : boundExternalName(valida.displayName),
        currencyCode: valida.currencyCode,
        timeZone: valida.timeZone,
        status: "activa" as const,
        checkedAt: ahora,
      };
      // Si la cuenta ya está vinculada a otra conexión activa, esa conexión se conserva: no se le quita la cuenta.
      const [previa] = await db
        .select({ providerAccountId: adAccount.providerAccountId, estado: providerAccount.status })
        .from(adAccount)
        .innerJoin(providerAccount, eq(providerAccount.id, adAccount.providerAccountId))
        .where(and(eq(adAccount.workspaceId, workspaceId), eq(adAccount.platform, valida.platform), eq(adAccount.externalId, valida.externalId)));
      const conservar = previa && previa.providerAccountId !== valida.providerAccountId && previa.estado === "activa";
      const [fila] = await db
        .insert(adAccount)
        .values(valores)
        .onConflictDoUpdate({
          target: [adAccount.workspaceId, adAccount.platform, adAccount.externalId],
          set: {
            ...(conservar ? {} : { providerAccountId: valores.providerAccountId }),
            loginCustomerId: valores.loginCustomerId,
            displayName: valores.displayName,
            currencyCode: valores.currencyCode,
            timeZone: valores.timeZone,
            status: valores.status,
            checkedAt: ahora,
          },
        })
        .returning(publicColumns);
      return fila as AdAccountRow;
    },

    /** Liga una cuenta a una web de este espacio. Una cuenta, una web; una cuenta por plataforma y web. */
    async linkToSite(id: string, siteId: string): Promise<AdAccountRow> {
      const cuenta = await this.get(id);
      if (!cuenta) throw new AdAccountNotFoundError();
      if (cuenta.siteId === siteId) return cuenta;
      if (cuenta.siteId !== null) throw new AdAccountLinkError("cuenta_ligada");
      const [web] = await db.select({ id: site.id }).from(site).where(and(eq(site.workspaceId, workspaceId), eq(site.id, siteId)));
      if (!web) throw new AdAccountNotFoundError();
      try {
        const [fila] = await db
          .update(adAccount)
          .set({ siteId })
          .where(and(scope(id), isNull(adAccount.siteId)))
          .returning(publicColumns);
        if (!fila) throw new AdAccountLinkError("cuenta_ligada");
        return fila as AdAccountRow;
      } catch (error) {
        if (error instanceof AdAccountLinkError) throw error;
        if (findPgError(error)?.constraint === "ad_account_site_platform_uq") throw new AdAccountLinkError("web_con_cuenta");
        throw error;
      }
    },

    async setStatus(id: string, status: AdAccountStatus): Promise<void> {
      if (!AD_ACCOUNT_STATUSES.includes(status)) throw new Error("Estado de cuenta publicitaria no válido.");
      const filas = await db.update(adAccount).set({ status }).where(scope(id)).returning({ id: adAccount.id });
      if (filas.length === 0) throw new AdAccountNotFoundError();
    },

    /** Marca la hora de la última comprobación de la cuenta. */
    async touchChecked(id: string, ahora: Date = new Date()): Promise<void> {
      await db.update(adAccount).set({ checkedAt: sql`${ahora.toISOString()}::timestamptz` }).where(scope(id));
    },
  };
}
