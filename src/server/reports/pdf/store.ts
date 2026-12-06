import { and, asc, eq, gt, lt, lte, or } from "drizzle-orm";
import type { ReportPeriod } from "../../../shared/report-schema";
import type { Database } from "../../db";
import { periodRange } from "../compose";
import { reportPdf } from "../../db/schema/reports";

/** Cuánto vive un PDF listo, uno pendiente sin atender y un fallo antes de poder reintentar. */
export const PDF_READY_TTL_MS = 60 * 60_000;
export const PDF_PENDING_TTL_MS = 10 * 60_000;
export const PDF_FAILED_TTL_MS = 2 * 60_000;

export type PdfStatus = "pendiente" | "generando" | "listo" | "fallido";
export interface PdfState {
  status: PdfStatus;
  errorCode: string | null;
}

/**
 * Pide el PDF de un informe y rango. Si ya hay uno vigente (pendiente, generando o listo) no se toca; un fallo o una
 * fila caducada vuelve a pendiente (la web no borra: reescribe). Todo va filtrado por espacio.
 */
export async function requestPdf(db: Database, workspaceId: string, reportId: string, rangeKey: string, ahora: Date = new Date()): Promise<PdfState> {
  const expiresAt = new Date(ahora.getTime() + PDF_PENDING_TTL_MS);
  const [fila] = await db
    .insert(reportPdf)
    .values({ workspaceId, reportId, rangeKey, status: "pendiente", expiresAt, createdAt: ahora })
    .onConflictDoUpdate({
      target: [reportPdf.reportId, reportPdf.rangeKey],
      set: { status: "pendiente", pdf: null, errorCode: null, expiresAt, createdAt: ahora },
      setWhere: and(eq(reportPdf.workspaceId, workspaceId), or(eq(reportPdf.status, "fallido"), lte(reportPdf.expiresAt, ahora))),
    })
    .returning({ status: reportPdf.status, errorCode: reportPdf.errorCode });
  if (fila) return fila as PdfState;
  // Había una fila vigente que no se tocó: se lee tal cual.
  return (await readPdfState(db, workspaceId, reportId, rangeKey, ahora)) ?? { status: "pendiente", errorCode: null };
}

const vigente = (workspaceId: string, reportId: string, rangeKey: string, ahora: Date) =>
  and(eq(reportPdf.workspaceId, workspaceId), eq(reportPdf.reportId, reportId), eq(reportPdf.rangeKey, rangeKey), gt(reportPdf.expiresAt, ahora));

/** Estado vigente del PDF de un informe y rango, sin los bytes. */
export async function readPdfState(db: Database, workspaceId: string, reportId: string, rangeKey: string, ahora: Date = new Date()): Promise<PdfState | undefined> {
  const [fila] = await db.select({ status: reportPdf.status, errorCode: reportPdf.errorCode }).from(reportPdf).where(vigente(workspaceId, reportId, rangeKey, ahora));
  return fila as PdfState | undefined;
}

/** Bytes del PDF listo y vigente, o `undefined`. */
export async function readPdfBytes(db: Database, workspaceId: string, reportId: string, rangeKey: string, ahora: Date = new Date()): Promise<Buffer | undefined> {
  const [fila] = await db.select({ pdf: reportPdf.pdf }).from(reportPdf).where(and(vigente(workspaceId, reportId, rangeKey, ahora), eq(reportPdf.status, "listo")));
  return fila?.pdf ?? undefined;
}

export interface PendingPdf {
  id: string;
  workspaceId: string;
  reportId: string;
  rangeKey: string;
  createdAt: Date;
}

/** Toma hasta `limite` PDF pendientes y los pasa a «generando» (`SKIP LOCKED`: dos trabajadores no toman el mismo). */
export async function claimPendingPdfs(db: Database, limite = 5, ahora: Date = new Date()): Promise<PendingPdf[]> {
  return db.transaction(async (tx) => {
    const filas = await tx
      .select({ id: reportPdf.id, workspaceId: reportPdf.workspaceId, reportId: reportPdf.reportId, rangeKey: reportPdf.rangeKey, createdAt: reportPdf.createdAt })
      .from(reportPdf)
      .where(and(eq(reportPdf.status, "pendiente"), gt(reportPdf.expiresAt, ahora)))
      .orderBy(asc(reportPdf.createdAt))
      .limit(limite)
      .for("update", { skipLocked: true });
    for (const f of filas) await tx.update(reportPdf).set({ status: "generando" }).where(and(eq(reportPdf.workspaceId, f.workspaceId), eq(reportPdf.id, f.id)));
    return filas;
  });
}

export async function finishPdf(db: Database, fila: Pick<PendingPdf, "id" | "workspaceId">, pdf: Buffer, ahora: Date = new Date()): Promise<void> {
  await db
    .update(reportPdf)
    .set({ status: "listo", pdf, errorCode: null, expiresAt: new Date(ahora.getTime() + PDF_READY_TTL_MS) })
    // Si el informe se editó mientras se generaba, la fila quedó caducada: el PDF no se resucita.
    .where(and(eq(reportPdf.workspaceId, fila.workspaceId), eq(reportPdf.id, fila.id), gt(reportPdf.expiresAt, ahora)));
}

export async function failPdf(db: Database, fila: Pick<PendingPdf, "id" | "workspaceId">, errorCode: string, ahora: Date = new Date()): Promise<void> {
  await db
    .update(reportPdf)
    .set({ status: "fallido", pdf: null, errorCode: errorCode.slice(0, 60), expiresAt: new Date(ahora.getTime() + PDF_FAILED_TTL_MS) })
    .where(and(eq(reportPdf.workspaceId, fila.workspaceId), eq(reportPdf.id, fila.id)));
}

/** Borra los PDF caducados. Devuelve cuántos. */
export async function purgeExpiredPdfs(db: Database, ahora: Date = new Date()): Promise<number> {
  const borrados = await db.delete(reportPdf).where(lt(reportPdf.expiresAt, ahora)).returning({ id: reportPdf.id });
  return borrados.length;
}

/** Clave del rango de un informe en un día: la misma que usa el resumen de IA (`desde_hasta`). */
export function pdfRangeKey(periodo: ReportPeriod, ahora: Date): string {
  const r = periodRange(periodo, ahora);
  return `${r.desde}_${r.hasta}`;
}
