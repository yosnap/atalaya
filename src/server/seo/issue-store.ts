import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../db";
import { seoAudit, seoIssue } from "../db/schema/seo";
import { seoSiteExclusion } from "../db/schema/crawler";
import { estaExcluida } from "../../shared/exclusiones";
import { checkDefinition } from "./checks";
import type { AuditAnalysis } from "./issues";

export interface ApplyAuditResult {
  inserted: number;
  reopened: number;
  updated: number;
  resolved: number;
  /** Problemas que estaban ignorados y esta auditoría ha vuelto a detectar: se mantienen ignorados. */
  ignored: number;
  /** Problemas de contenido que no entran como abiertos: páginas no indexables o URL excluidas por una regla. */
  excluded: number;
  open: number;
}

/**
 * Aplica el resultado de una auditoría a los problemas de la web, en una sola transacción y de forma idempotente.
 * Tabla de transiciones de una fila ya existente que la auditoría vuelve a detectar:
 * - `resuelto` → se **reabre** (`abierto`) y se limpia la resolución manual (`resolvedAt`, `resolvedBy`): la auditoría manda.
 * - `ignorado` → **se mantiene ignorado**; solo se refrescan los datos de la detección (`lastSeenAt`, `severity`, `detail`).
 * - `abierto` → se actualiza.
 * - `excluido` → se mantiene mientras siga cumpliendo una regla o la página siga sin poder indexarse; si no, se reabre.
 * Un problema de contenido que cumple una regla de exclusión (o está en una página no indexable) entra como `excluido`;
 * un `ignorado` se respeta tal cual. Los fallos técnicos nunca se excluyen.
 * Los que la auditoría ya no ve: solo los `abierto` pasan a `resuelto` (resolución automática, sin `resolvedBy`);
 * los `resuelto` e `ignorado` se quedan donde están. Reprocesar la misma auditoría no duplica nada.
 */
export async function applyAuditIssues(db: Database, scope: { workspaceId: string; siteId: string; auditId: string }, analysis: AuditAnalysis, now: Date = new Date()): Promise<ApplyAuditResult> {
  const { workspaceId, siteId, auditId } = scope;
  return db.transaction(async (tx) => {
    // Serializa auditorías de la misma web para que dos procesados no se pisen.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`seo_issue:${siteId}`}))`);
    // Las reglas se leen con el cerrojo ya tomado: un cambio de reglas concurrente no deja pasar una lista caduca.
    const patrones = await patronesActivos(tx, workspaceId, siteId);
    const [auditoria] = await tx.select({ id: seoAudit.id }).from(seoAudit).where(and(eq(seoAudit.workspaceId, workspaceId), eq(seoAudit.siteId, siteId), eq(seoAudit.id, auditId)));
    if (!auditoria) throw new Error("La auditoría no existe en este espacio y web.");

    const previos = await tx
      .select({ id: seoIssue.id, fingerprint: seoIssue.fingerprint, status: seoIssue.status, lastSeenAuditId: seoIssue.lastSeenAuditId })
      .from(seoIssue)
      .where(and(eq(seoIssue.workspaceId, workspaceId), eq(seoIssue.siteId, siteId)));
    const porHuella = new Map(previos.map((p) => [p.fingerprint, p]));
    const result: ApplyAuditResult = { inserted: 0, reopened: 0, updated: 0, resolved: 0, ignored: 0, excluded: 0, open: 0 };
    const vistos = new Set<string>();

    for (const c of analysis.issues) {
      vistos.add(c.fingerprint);
      const previo = porHuella.get(c.fingerprint);
      const porRegla = !c.paginaNoIndexable && checkDefinition(c.checkCode)?.tipo === "contenido" && estaExcluida(patrones, c.url);
      const excluido = c.paginaNoIndexable === true || porRegla;
      const detalle = porRegla ? { ...c.detail, exclusion: "regla" } : c.detail;
      if (previo?.status === "ignorado") result.ignored += 1;
      else if (excluido) result.excluded += 1;
      else result.open += 1;
      if (!previo) {
        await tx.insert(seoIssue).values({ workspaceId, siteId, publicId: c.publicId, fingerprint: c.fingerprint, checkCode: c.checkCode, severity: c.severity, url: c.url, detail: detalle, status: excluido ? "excluido" : "abierto", firstSeenAuditId: auditId, lastSeenAuditId: auditId, firstSeenAt: now, lastSeenAt: now });
        result.inserted += 1;
        continue;
      }
      const donde = and(eq(seoIssue.workspaceId, workspaceId), eq(seoIssue.id, previo.id));
      if (previo.status === "ignorado") {
        // Ignorado se mantiene ignorado aunque reaparezca: solo se refrescan los datos de la detección.
        await tx.update(seoIssue).set({ severity: c.severity, url: c.url, detail: c.detail, lastSeenAuditId: auditId, lastSeenAt: now }).where(donde);
      } else if (excluido) {
        await tx.update(seoIssue).set({ status: "excluido", severity: c.severity, url: c.url, detail: detalle, lastSeenAuditId: auditId, lastSeenAt: now, resolvedAt: null, resolvedBy: null }).where(donde);
      } else if (previo.status === "resuelto" || previo.status === "excluido") {
        // La auditoría manda: un resuelto que reaparece se reabre y se limpia la resolución manual.
        result.reopened += 1;
        await tx.update(seoIssue).set({ status: "abierto", severity: c.severity, url: c.url, detail: c.detail, lastSeenAuditId: auditId, lastSeenAt: now, resolvedAt: null, resolvedBy: null }).where(donde);
      } else {
        result.updated += 1;
        await tx.update(seoIssue).set({ status: "abierto", severity: c.severity, url: c.url, detail: c.detail, lastSeenAuditId: auditId, lastSeenAt: now, resolvedAt: null }).where(donde);
      }
    }

    const aResolver = previos.filter((p) => (p.status === "abierto" || p.status === "excluido") && !vistos.has(p.fingerprint)).map((p) => p.id);
    if (aResolver.length > 0) {
      await tx.update(seoIssue).set({ status: "resuelto", resolvedAt: now }).where(and(eq(seoIssue.workspaceId, workspaceId), inArray(seoIssue.id, aResolver)));
      result.resolved = aResolver.length;
    }
    return result;
  });
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function patronesActivos(tx: Tx, workspaceId: string, siteId: string): Promise<string[]> {
  const filas = await tx
    .select({ pattern: seoSiteExclusion.pattern })
    .from(seoSiteExclusion)
    .where(and(eq(seoSiteExclusion.workspaceId, workspaceId), eq(seoSiteExclusion.siteId, siteId), eq(seoSiteExclusion.active, true)));
  return filas.map((f) => f.pattern);
}

/**
 * Aplica las reglas de exclusión vigentes a los problemas ya guardados de una web, sin borrar nada: los de contenido
 * abiertos cuya URL cumple una regla pasan a `excluido`, y los excluidos por una regla que ya no se cumple se reabren.
 * Los excluidos por página no indexable no se tocan (los gestiona la auditoría). Devuelve cuántos cambian.
 * Debe llamarse dentro de una transacción que ya tenga el cerrojo de la web (las reglas se leen aquí).
 */
export async function aplicarExclusionesEnTx(tx: Tx, scope: { workspaceId: string; siteId: string }): Promise<{ excluidos: number; reabiertos: number }> {
  const { workspaceId, siteId } = scope;
  const patrones = await patronesActivos(tx, workspaceId, siteId);
  const filas = await tx
    .select({ id: seoIssue.id, url: seoIssue.url, checkCode: seoIssue.checkCode, status: seoIssue.status, detail: seoIssue.detail })
    .from(seoIssue)
    .where(and(eq(seoIssue.workspaceId, workspaceId), eq(seoIssue.siteId, siteId), inArray(seoIssue.status, ["abierto", "excluido"])));
  const aExcluir: typeof filas = [];
  const aReabrir: typeof filas = [];
  for (const f of filas) {
    const coincide = checkDefinition(f.checkCode)?.tipo === "contenido" && estaExcluida(patrones, f.url);
    const marca = (f.detail as Record<string, unknown> | null)?.exclusion;
    if (f.status === "abierto" && coincide) aExcluir.push(f);
    else if (f.status === "excluido" && marca === "regla" && !coincide) aReabrir.push(f);
  }
  for (const f of aExcluir) {
    await tx
      .update(seoIssue)
      .set({ status: "excluido", detail: { ...((f.detail as Record<string, unknown> | null) ?? {}), exclusion: "regla" } })
      .where(and(eq(seoIssue.workspaceId, workspaceId), eq(seoIssue.id, f.id), eq(seoIssue.status, "abierto")));
  }
  for (const f of aReabrir) {
    const { exclusion: _quitada, ...resto } = (f.detail as Record<string, unknown> | null) ?? {};
    await tx
      .update(seoIssue)
      .set({ status: "abierto", detail: resto })
      .where(and(eq(seoIssue.workspaceId, workspaceId), eq(seoIssue.id, f.id), eq(seoIssue.status, "excluido")));
  }
  return { excluidos: aExcluir.length, reabiertos: aReabrir.length };
}

export async function aplicarExclusiones(db: Database, scope: { workspaceId: string; siteId: string }): Promise<{ excluidos: number; reabiertos: number }> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`seo_issue:${scope.siteId}`}))`);
    return aplicarExclusionesEnTx(tx, scope);
  });
}
