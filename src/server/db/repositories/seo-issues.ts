import { and, asc, count, eq, gt, or } from "drizzle-orm";
import { z } from "zod";
import { decodeCursor, encodeCursor, type Page } from "../../../shared/pagination";
import { SEO_ISSUE_SEVERITIES, type SeoIssueSeverity, type SeoIssueStatus } from "../../../shared/seo";
import type { Database } from "../connection";
import { InvalidCursorError } from "../errors";
import { seoIssue } from "../schema/seo";

export interface SeoIssueSummary {
  publicId: string;
  siteId: string;
  checkCode: string;
  severity: string;
  url: string;
  detail: Record<string, unknown>;
  status: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
  resolvedAt: Date | null;
}

const columnas = {
  publicId: seoIssue.publicId,
  siteId: seoIssue.siteId,
  checkCode: seoIssue.checkCode,
  severity: seoIssue.severity,
  url: seoIssue.url,
  detail: seoIssue.detail,
  status: seoIssue.status,
  firstSeenAt: seoIssue.firstSeenAt,
  lastSeenAt: seoIssue.lastSeenAt,
  resolvedAt: seoIssue.resolvedAt,
};

const cursorSchema = z.tuple([z.string(), z.string()]);

/** Problemas de SEO de una web, por cursor estable (`url`, `public_id`). Todo filtra por espacio. */
export function createSeoIssuesRepository(db: Database, workspaceId: string) {
  return {
    async list(siteId: string, opciones: { status?: SeoIssueStatus; severity?: SeoIssueSeverity; limit: number; cursor?: string }): Promise<Page<SeoIssueSummary>> {
      const previo = opciones.cursor === undefined ? undefined : decodeCursor(opciones.cursor, cursorSchema);
      if (opciones.cursor !== undefined && !previo) throw new InvalidCursorError();
      const filas = await db
        .select(columnas)
        .from(seoIssue)
        .where(
          and(
            eq(seoIssue.workspaceId, workspaceId),
            eq(seoIssue.siteId, siteId),
            opciones.status ? eq(seoIssue.status, opciones.status) : undefined,
            opciones.severity ? eq(seoIssue.severity, opciones.severity) : undefined,
            previo ? or(gt(seoIssue.url, previo[0]), and(eq(seoIssue.url, previo[0]), gt(seoIssue.publicId, previo[1]))) : undefined,
          ),
        )
        .orderBy(asc(seoIssue.url), asc(seoIssue.publicId))
        .limit(opciones.limit + 1);
      const hay = filas.length > opciones.limit;
      const items = hay ? filas.slice(0, opciones.limit) : filas;
      const ultimo = items.at(-1);
      return { items, nextCursor: hay && ultimo ? encodeCursor([ultimo.url, ultimo.publicId]) : null };
    },

    /** Problemas abiertos por gravedad (todas las gravedades salen, también con cero). */
    async openCounts(siteId: string): Promise<Record<SeoIssueSeverity, number>> {
      const filas = await db
        .select({ severity: seoIssue.severity, total: count() })
        .from(seoIssue)
        .where(and(eq(seoIssue.workspaceId, workspaceId), eq(seoIssue.siteId, siteId), eq(seoIssue.status, "abierto")))
        .groupBy(seoIssue.severity);
      const cuentas = Object.fromEntries(SEO_ISSUE_SEVERITIES.map((g) => [g, 0])) as Record<SeoIssueSeverity, number>;
      for (const f of filas) if (f.severity in cuentas) cuentas[f.severity as SeoIssueSeverity] = f.total;
      return cuentas;
    },
  };
}
