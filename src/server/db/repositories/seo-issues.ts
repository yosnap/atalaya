import { and, asc, count, eq, gt, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { decodeCursor, encodeCursor, type Page } from "../../../shared/pagination";
import { SEO_ISSUE_SEVERITIES, type SeoIssueSeverity, type SeoIssueStatus } from "../../../shared/seo";
import type { Database } from "../connection";
import { InvalidCursorError } from "../errors";
import { seoIssue } from "../schema/seo";
import { aplicarExclusionesEnTx } from "../../seo/issue-store";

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

/** Qué estado se espera ahora y a cuál se pasa en cada acción manual, con las columnas de quién y cuándo. */
function objetivoAccion(accion: "resolver" | "ignorar" | "deshacer", usuarioId: string, now: Date) {
  if (accion === "resolver") return { esperado: "abierto", set: { status: "resuelto", resolvedBy: usuarioId, resolvedAt: now } };
  if (accion === "ignorar") return { esperado: "abierto", set: { status: "ignorado", ignoredBy: usuarioId, ignoredAt: now } };
  return { esperado: "ignorado", set: { status: "abierto", ignoredBy: null, ignoredAt: null } };
}

/** Problemas de SEO de una web, por cursor estable (`url`, `public_id`). Todo filtra por espacio. */
export function createSeoIssuesRepository(db: Database, workspaceId: string) {
  return {
    async list(siteId: string, opciones: { status?: SeoIssueStatus; severity?: SeoIssueSeverity; checkCode?: string; auditId?: string; limit: number; cursor?: string }): Promise<Page<SeoIssueSummary>> {
      const previo = opciones.cursor === undefined ? undefined : decodeCursor(opciones.cursor, cursorSchema);
      if (opciones.cursor !== undefined && !previo) throw new InvalidCursorError();
      const filas = await db
        .select(columnas)
        .from(seoIssue)
        .where(
          and(
            eq(seoIssue.workspaceId, workspaceId),
            eq(seoIssue.siteId, siteId),
            opciones.status ? eq(seoIssue.status, opciones.status) : ne(seoIssue.status, "excluido"),
            opciones.severity ? eq(seoIssue.severity, opciones.severity) : undefined,
            opciones.checkCode ? eq(seoIssue.checkCode, opciones.checkCode) : undefined,
            opciones.auditId ? or(eq(seoIssue.firstSeenAuditId, opciones.auditId), eq(seoIssue.lastSeenAuditId, opciones.auditId)) : undefined,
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

    /** Problemas de una web por su identificador público, en el orden pedido. Los de otra web no salen. */
    async byPublicIds(siteId: string, publicIds: string[]): Promise<SeoIssueSummary[]> {
      if (publicIds.length === 0) return [];
      return db
        .select(columnas)
        .from(seoIssue)
        .where(and(eq(seoIssue.workspaceId, workspaceId), eq(seoIssue.siteId, siteId), ne(seoIssue.status, "excluido"), inArray(seoIssue.publicId, publicIds)));
    },

    /**
     * Problemas abiertos de varias webs en una sola consulta, agrupados por web y gravedad. Es la versión de
     * espacio de `openCounts`: la portada de inicio no puede llamar una vez por web.
     */
    async openCountsBySite(siteIds: string[]): Promise<Map<string, Record<SeoIssueSeverity, number>>> {
      // Solo devuelve las webs con filas: un id de otro espacio no aparece ni con ceros.
      const cuentas = new Map<string, Record<SeoIssueSeverity, number>>();
      if (siteIds.length === 0) return cuentas;
      const filas = await db
        .select({ siteId: seoIssue.siteId, severity: seoIssue.severity, total: count() })
        .from(seoIssue)
        .where(and(eq(seoIssue.workspaceId, workspaceId), inArray(seoIssue.siteId, siteIds), eq(seoIssue.status, "abierto")))
        .groupBy(seoIssue.siteId, seoIssue.severity);
      for (const f of filas) {
        const porGravedad = cuentas.get(f.siteId) ?? (Object.fromEntries(SEO_ISSUE_SEVERITIES.map((g) => [g, 0])) as Record<SeoIssueSeverity, number>);
        if (f.severity in porGravedad) porGravedad[f.severity as SeoIssueSeverity] = f.total;
        cuentas.set(f.siteId, porGravedad);
      }
      return cuentas;
    },

    /**
     * Conteo de problemas agrupado por comprobación (para la vista agrupada). Devuelve una fila por
     * comprobación con el recuento por estado y el total. Respeta el filtro de gravedad si viene.
     */
    async groupCounts(siteId: string, severity?: SeoIssueSeverity): Promise<Array<{ checkCode: string; severity: string; abierto: number; resuelto: number; ignorado: number; total: number }>> {
      const filas = await db
        .select({ checkCode: seoIssue.checkCode, severity: seoIssue.severity, status: seoIssue.status, total: count() })
        .from(seoIssue)
        .where(and(eq(seoIssue.workspaceId, workspaceId), eq(seoIssue.siteId, siteId), severity ? eq(seoIssue.severity, severity) : undefined))
        .groupBy(seoIssue.checkCode, seoIssue.severity, seoIssue.status);
      const grupos = new Map<string, { checkCode: string; severity: string; abierto: number; resuelto: number; ignorado: number; total: number }>();
      for (const f of filas) {
        // Un problema excluido por una regla o por una página no indexable no existe para las lecturas.
        if (f.status === "excluido") continue;
        let g = grupos.get(f.checkCode);
        if (!g) {
          g = { checkCode: f.checkCode, severity: f.severity, abierto: 0, resuelto: 0, ignorado: 0, total: 0 };
          grupos.set(f.checkCode, g);
        }
        if (f.status === "abierto") g.abierto += f.total;
        else if (f.status === "resuelto") g.resuelto += f.total;
        else if (f.status === "ignorado") g.ignorado += f.total;
        g.total += f.total;
      }
      return [...grupos.values()];
    },

    /** URLs distintas con algún problema abierto, para el estado de indexación. */
    async openUrls(siteId: string, tope: number): Promise<string[]> {
      const filas = await db
        .selectDistinct({ url: seoIssue.url })
        .from(seoIssue)
        .where(and(eq(seoIssue.workspaceId, workspaceId), eq(seoIssue.siteId, siteId), eq(seoIssue.status, "abierto")))
        .orderBy(asc(seoIssue.url))
        .limit(tope);
      return filas.map((f) => f.url);
    },

    /**
     * Problemas abiertos para construir el plan de acción: solo las columnas necesarias (sin `detail`,
     * que puede llegar a 8 KB por fila), ordenados por comprobación y URL, con tope de filas.
     */
    async abiertosParaPlan(siteId: string, tope: number, checkCodes?: string[]): Promise<Array<{ checkCode: string; severity: string; url: string }>> {
      if (checkCodes && checkCodes.length === 0) return [];
      return db
        .select({ checkCode: seoIssue.checkCode, severity: seoIssue.severity, url: seoIssue.url })
        .from(seoIssue)
        .where(
          and(
            eq(seoIssue.workspaceId, workspaceId),
            eq(seoIssue.siteId, siteId),
            eq(seoIssue.status, "abierto"),
            checkCodes ? inArray(seoIssue.checkCode, checkCodes) : undefined,
          ),
        )
        // Gravedad primero, con su orden real (crítica, alta, media, baja): si el tope corta, se lleva lo más grave.
        .orderBy(sql`case ${seoIssue.severity} when 'critica' then 0 when 'alta' then 1 when 'media' then 2 else 3 end`, asc(seoIssue.checkCode), asc(seoIssue.url), asc(seoIssue.publicId))
        .limit(tope);
    },

    /**
     * Identificadores públicos de los problemas abiertos de una web con los filtros de la vista, con tope.
     * Alimenta «seleccionar los N con este filtro»: el cliente nunca inventa la lista.
     */
    async idsAbiertos(siteId: string, opciones: { gravedad?: string; checkCodes?: string[]; tope: number }): Promise<{ ids: string[]; fuera: number }> {
      if (opciones.checkCodes && opciones.checkCodes.length === 0) return { ids: [], fuera: 0 };
      const total = await this.countAbiertos(siteId, opciones);
      const filas = await db
        .select({ publicId: seoIssue.publicId })
        .from(seoIssue)
        .where(
          and(
            eq(seoIssue.workspaceId, workspaceId),
            eq(seoIssue.siteId, siteId),
            eq(seoIssue.status, "abierto"),
            opciones.gravedad ? eq(seoIssue.severity, opciones.gravedad) : undefined,
            opciones.checkCodes ? inArray(seoIssue.checkCode, opciones.checkCodes) : undefined,
          ),
        )
        .orderBy(asc(seoIssue.checkCode), asc(seoIssue.url), asc(seoIssue.publicId))
        .limit(opciones.tope + 1);
      const ids = filas.slice(0, opciones.tope).map((f) => f.publicId);
      // El tope de la consulta es tope + 1, así que «fuera» sale del recuento exacto, no del tamaño de la página.
      return { ids, fuera: Math.max(0, total - ids.length) };
    },

    /** Cuántos problemas abiertos cumplen los filtros (para el aviso de «quedan fuera» y el plan). */
    async countAbiertos(siteId: string, opciones: { gravedad?: string; checkCodes?: string[] } = {}): Promise<number> {
      if (opciones.checkCodes && opciones.checkCodes.length === 0) return 0;
      const [fila] = await db
        .select({ total: count() })
        .from(seoIssue)
        .where(
          and(
            eq(seoIssue.workspaceId, workspaceId),
            eq(seoIssue.siteId, siteId),
            eq(seoIssue.status, "abierto"),
            opciones.gravedad ? eq(seoIssue.severity, opciones.gravedad) : undefined,
            opciones.checkCodes ? inArray(seoIssue.checkCode, opciones.checkCodes) : undefined,
          ),
        );
      return fila?.total ?? 0;
    },

    /**
     * Cambia el estado de una lista de problemas en una sola transacción, con un solo cerrojo por web y un
     * solo `UPDATE` acotado por espacio, web, estado esperado e ids. Devuelve cuántos cambió.
     */
    async cambiarEstadoLista(opts: {
      siteId: string;
      accion: "resolver" | "ignorar";
      publicIds: string[];
      usuarioId: string;
      now: Date;
    }): Promise<{ actualizados: number }> {
      if (opts.publicIds.length === 0) return { actualizados: 0 };
      const { esperado, set } = objetivoAccion(opts.accion, opts.usuarioId, opts.now);
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`seo_issue:${opts.siteId}`}))`);
        const filas = await tx
          .update(seoIssue)
          .set(set)
          .where(
            and(
              eq(seoIssue.workspaceId, workspaceId),
              eq(seoIssue.siteId, opts.siteId),
              eq(seoIssue.status, esperado),
              inArray(seoIssue.publicId, opts.publicIds),
            ),
          )
          .returning({ id: seoIssue.id });
        return { actualizados: filas.length };
      });
    },

    /**
     * Cambia el estado de uno o varios problemas, en transacción con el mismo cerrojo por web que
     * `applyAuditIssues`. El `UPDATE` es condicional al estado esperado: si el problema cambió de estado
     * entretanto (p. ej. lo resolvió la auditoría), no se pisa. Individual por `publicId` o por lote
     * `checkCode` con tope de filas. Devuelve cuántos cambió de verdad y si quedaron más fuera del tope.
     */
    async cambiarEstado(opts: {
      siteId: string;
      accion: "resolver" | "ignorar" | "deshacer";
      publicId?: string;
      checkCode?: string;
      usuarioId: string;
      now: Date;
      tope?: number;
    }): Promise<{ actualizados: number; hayMas: boolean }> {
      const { siteId, accion, usuarioId, now, tope = 200 } = opts;
      const { esperado, set } = objetivoAccion(accion, usuarioId, now);
      const esLote = opts.publicId === undefined;
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`seo_issue:${siteId}`}))`);
        const base = and(eq(seoIssue.workspaceId, workspaceId), eq(seoIssue.siteId, siteId), eq(seoIssue.status, esperado));
        if (!esLote) {
          const filas = await tx.update(seoIssue).set(set).where(and(base, eq(seoIssue.publicId, opts.publicId as string))).returning({ id: seoIssue.id });
          // Un ignorado que vuelve a abierto no se salta las reglas: se reaplican con el cerrojo ya tomado.
          if (accion === "deshacer" && filas.length > 0) await aplicarExclusionesEnTx(tx, { workspaceId, siteId });
          return { actualizados: filas.length, hayMas: false };
        }
        const candidatos = await tx
          .select({ id: seoIssue.id })
          .from(seoIssue)
          .where(and(base, eq(seoIssue.checkCode, opts.checkCode as string)))
          .orderBy(asc(seoIssue.url), asc(seoIssue.publicId))
          .limit(tope + 1);
        const ids = candidatos.slice(0, tope).map((c) => c.id);
        if (ids.length > 0) await tx.update(seoIssue).set(set).where(and(eq(seoIssue.workspaceId, workspaceId), inArray(seoIssue.id, ids)));
        if (accion === "deshacer" && ids.length > 0) await aplicarExclusionesEnTx(tx, { workspaceId, siteId });
        return { actualizados: ids.length, hayMas: candidatos.length > tope };
      });
    },
  };
}
