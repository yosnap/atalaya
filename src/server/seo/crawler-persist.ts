import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import type { Database } from "../db";
import { seoAuditCheckCount, seoImage, seoImageSource, seoLink, seoLinkSource, seoPage } from "../db/schema/crawler";
import { seoAudit } from "../db/schema/seo";
import type { DetalleRastreo } from "./crawler-detail";

/** Auditorías terminadas cuyo detalle se conserva por web; las anteriores solo conservan el recuento por regla. */
export const AUDITORIAS_CON_DETALLE = 2;
const LOTE = 1000;

interface Alcance {
  workspaceId: string;
  siteId: string;
  auditId: string;
}

async function insertarPorLotes<T>(filas: readonly T[], insertar: (lote: T[]) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < filas.length; i += LOTE) await insertar(filas.slice(i, i + LOTE));
}

/**
 * Sustituye en una sola transacción el detalle de una auditoría por el nuevo. Es idempotente: un reintento tras un fallo
 * a medias borra lo que hubiera de esa misma auditoría y lo vuelve a escribir, y nunca toca otra auditoría ni otra web.
 * Si falla, la transacción deshace todo y queda lo anterior.
 */
export async function guardarDetalleRastreo(db: Database, alcance: Alcance, detalle: DetalleRastreo, ahora: Date, incompleto: boolean): Promise<void> {
  const { workspaceId, siteId, auditId } = alcance;
  await db.transaction(async (tx) => {
    const filtro = <T extends { workspaceId: unknown; siteId: unknown; auditId: unknown }>(t: T) => and(eq(t.workspaceId as never, workspaceId), eq(t.siteId as never, siteId), eq(t.auditId as never, auditId));
    // Los orígenes caen en cascada al borrar su enlace o imagen.
    await tx.delete(seoLink).where(filtro(seoLink));
    await tx.delete(seoImage).where(filtro(seoImage));
    await tx.delete(seoPage).where(filtro(seoPage));
    await tx.delete(seoAuditCheckCount).where(filtro(seoAuditCheckCount));
    await insertarPorLotes(detalle.paginas, (l) => tx.insert(seoPage).values(l));
    await insertarPorLotes(detalle.enlaces, (l) => tx.insert(seoLink).values(l));
    await insertarPorLotes(detalle.origenesEnlace, (l) => tx.insert(seoLinkSource).values(l));
    await insertarPorLotes(detalle.imagenes, (l) => tx.insert(seoImage).values(l));
    await insertarPorLotes(detalle.origenesImagen, (l) => tx.insert(seoImageSource).values(l));
    await insertarPorLotes(detalle.conteos, (l) => tx.insert(seoAuditCheckCount).values(l.map((c) => ({ workspaceId, siteId, auditId, ...c }))));
    await tx
      .update(seoAudit)
      .set({
        linksTruncados: detalle.enlacesTruncados,
        imagenesTruncadas: detalle.imagenesTruncadas,
        aparicionesTruncadas: detalle.aparicionesTruncadas,
        detalleGuardadoAt: ahora,
        detalleIncompleto: incompleto,
      })
      .where(and(eq(seoAudit.workspaceId, workspaceId), eq(seoAudit.siteId, siteId), eq(seoAudit.id, auditId)));
  });
}

/**
 * Poda el detalle de las auditorías terminadas más antiguas de la web y deja las {@link AUDITORIAS_CON_DETALLE} últimas. Solo mira
 * auditorías `terminada`: la que se está ingeriendo aún no lo es y no se toca. El recuento por regla se conserva siempre.
 * Devuelve cuántas auditorías se podaron.
 */
export async function podarDetalleAntiguo(db: Database, workspaceId: string, siteId: string): Promise<number> {
  const conDetalle = await db
    .select({ id: seoAudit.id })
    .from(seoAudit)
    .where(and(eq(seoAudit.workspaceId, workspaceId), eq(seoAudit.siteId, siteId), eq(seoAudit.status, "terminada"), isNotNull(seoAudit.detalleGuardadoAt)))
    .orderBy(desc(seoAudit.finishedAt), desc(seoAudit.id));
  const viejas = conDetalle.slice(AUDITORIAS_CON_DETALLE).map((a) => a.id);
  if (viejas.length === 0) return 0;
  await db.transaction(async (tx) => {
    for (const t of [seoLink, seoImage, seoPage]) await tx.delete(t).where(and(eq(t.workspaceId, workspaceId), eq(t.siteId, siteId), inArray(t.auditId, viejas)));
    await tx.update(seoAudit).set({ detalleGuardadoAt: null }).where(and(eq(seoAudit.workspaceId, workspaceId), eq(seoAudit.siteId, siteId), inArray(seoAudit.id, viejas)));
  });
  return viejas.length;
}
