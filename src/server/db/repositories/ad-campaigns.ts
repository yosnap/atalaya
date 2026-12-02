import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { AD_CAMPAIGN_STATUSES, boundExternalName, type AdCampaignStatus } from "../../../shared/campaigns";
import type { Database } from "../connection";
import { adCampaign } from "../schema/campaigns";

const publicColumns = {
  id: adCampaign.id,
  workspaceId: adCampaign.workspaceId,
  adAccountId: adCampaign.adAccountId,
  externalId: adCampaign.externalId,
  name: adCampaign.name,
  status: adCampaign.status,
  firstSeenAt: adCampaign.firstSeenAt,
  lastSeenAt: adCampaign.lastSeenAt,
};

export interface AdCampaignRow {
  id: string;
  workspaceId: string;
  adAccountId: string;
  externalId: string;
  name: string;
  status: AdCampaignStatus;
  firstSeenAt: Date;
  lastSeenAt: Date;
}

const vista = z.strictObject({
  externalId: z.string().trim().min(1).max(64),
  name: z.string().max(5000),
  status: z.enum(AD_CAMPAIGN_STATUSES),
});
export type AdCampaignSeen = z.input<typeof vista>;

/** Campañas de las cuentas de un espacio. La web solo lee; el trabajador las inserta y actualiza. */
export function createAdCampaignsRepository(db: Database, workspaceId: string) {
  return {
    async listForAccount(adAccountId: string): Promise<AdCampaignRow[]> {
      const filas = await db
        .select(publicColumns)
        .from(adCampaign)
        .where(and(eq(adCampaign.workspaceId, workspaceId), eq(adCampaign.adAccountId, adAccountId)))
        .orderBy(asc(adCampaign.firstSeenAt));
      return filas as AdCampaignRow[];
    },

    async get(id: string): Promise<AdCampaignRow | undefined> {
      const [fila] = await db.select(publicColumns).from(adCampaign).where(and(eq(adCampaign.workspaceId, workspaceId), eq(adCampaign.id, id)));
      return fila as AdCampaignRow | undefined;
    },

    /** Inserta la campaña si es nueva y, si ya existe, actualiza nombre, estado y última vez vista. */
    async upsertSeen(adAccountId: string, entrada: AdCampaignSeen, ahora: Date = new Date()): Promise<AdCampaignRow> {
      const valida = vista.parse(entrada);
      const nombre = boundExternalName(valida.name);
      const [fila] = await db
        .insert(adCampaign)
        .values({ workspaceId, adAccountId, externalId: valida.externalId, name: nombre, status: valida.status, firstSeenAt: ahora, lastSeenAt: ahora })
        .onConflictDoUpdate({
          target: [adCampaign.adAccountId, adCampaign.externalId],
          set: { name: nombre, status: valida.status, lastSeenAt: ahora },
        })
        .returning(publicColumns);
      return fila as AdCampaignRow;
    },
  };
}
