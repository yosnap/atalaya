import { eq } from "drizzle-orm";
import type { Database } from "../connection";
import { reportBranding } from "../schema/reports";

export interface ReportBrandingRow {
  companyName: string;
  logo: Buffer | null;
  logoMime: string | null;
}

/** Marca blanca del espacio. El rol web escribe; el trabajador solo lee. Nunca se borra la fila: sin marca no hay fila. */
export function createReportBrandingRepository(db: Database, workspaceId: string) {
  return {
    async get(): Promise<ReportBrandingRow | undefined> {
      const [fila] = await db
        .select({ companyName: reportBranding.companyName, logo: reportBranding.logo, logoMime: reportBranding.logoMime })
        .from(reportBranding)
        .where(eq(reportBranding.workspaceId, workspaceId));
      return fila;
    },

    /** `logo` indefinido conserva el actual; `null` lo quita; un valor lo sustituye. */
    async upsert(input: { companyName: string; logo?: { bytes: Buffer; mime: string } | null }): Promise<void> {
      const logo = input.logo === undefined ? {} : input.logo === null ? { logo: null, logoMime: null } : { logo: input.logo.bytes, logoMime: input.logo.mime };
      await db
        .insert(reportBranding)
        .values({ workspaceId, companyName: input.companyName, ...logo })
        .onConflictDoUpdate({ target: reportBranding.workspaceId, set: { companyName: input.companyName, ...logo } });
    },
  };
}
