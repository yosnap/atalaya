import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../db";
import { seoAudit, seoIssue } from "../db/schema/seo";
import type { AuditAnalysis } from "./issues";

export interface ApplyAuditResult {
  inserted: number;
  reopened: number;
  updated: number;
  resolved: number;
  open: number;
}

/**
 * Aplica el resultado de una auditoría a los problemas de la web, en una sola transacción y de forma idempotente:
 * los vistos se insertan o se actualizan (un resuelto que reaparece se reabre con el mismo identificador) y los
 * abiertos que esta auditoría no ha visto pasan a resueltos. Reprocesar la misma auditoría no duplica nada.
 */
export async function applyAuditIssues(db: Database, scope: { workspaceId: string; siteId: string; auditId: string }, analysis: AuditAnalysis, now: Date = new Date()): Promise<ApplyAuditResult> {
  const { workspaceId, siteId, auditId } = scope;
  return db.transaction(async (tx) => {
    // Serializa auditorías de la misma web para que dos procesados no se pisen.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`seo_issue:${siteId}`}))`);
    const [auditoria] = await tx.select({ id: seoAudit.id }).from(seoAudit).where(and(eq(seoAudit.workspaceId, workspaceId), eq(seoAudit.siteId, siteId), eq(seoAudit.id, auditId)));
    if (!auditoria) throw new Error("La auditoría no existe en este espacio y web.");

    const previos = await tx
      .select({ id: seoIssue.id, fingerprint: seoIssue.fingerprint, status: seoIssue.status, lastSeenAuditId: seoIssue.lastSeenAuditId })
      .from(seoIssue)
      .where(and(eq(seoIssue.workspaceId, workspaceId), eq(seoIssue.siteId, siteId)));
    const porHuella = new Map(previos.map((p) => [p.fingerprint, p]));
    const result: ApplyAuditResult = { inserted: 0, reopened: 0, updated: 0, resolved: 0, open: analysis.issues.length };
    const vistos = new Set<string>();

    for (const c of analysis.issues) {
      vistos.add(c.fingerprint);
      const previo = porHuella.get(c.fingerprint);
      if (!previo) {
        await tx.insert(seoIssue).values({ workspaceId, siteId, publicId: c.publicId, fingerprint: c.fingerprint, checkCode: c.checkCode, severity: c.severity, url: c.url, detail: c.detail, status: "abierto", firstSeenAuditId: auditId, lastSeenAuditId: auditId, firstSeenAt: now, lastSeenAt: now });
        result.inserted += 1;
        continue;
      }
      if (previo.status === "resuelto") result.reopened += 1;
      else result.updated += 1;
      await tx
        .update(seoIssue)
        .set({ status: "abierto", severity: c.severity, url: c.url, detail: c.detail, lastSeenAuditId: auditId, lastSeenAt: now, resolvedAt: null })
        .where(and(eq(seoIssue.workspaceId, workspaceId), eq(seoIssue.id, previo.id)));
    }

    const aResolver = previos.filter((p) => p.status === "abierto" && !vistos.has(p.fingerprint)).map((p) => p.id);
    if (aResolver.length > 0) {
      await tx.update(seoIssue).set({ status: "resuelto", resolvedAt: now }).where(and(eq(seoIssue.workspaceId, workspaceId), inArray(seoIssue.id, aResolver)));
      result.resolved = aResolver.length;
    }
    return result;
  });
}
