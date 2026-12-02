import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { REPORT_LINK_VALID_DAYS, REPORT_PURGE_AFTER_DAYS, type ReportLinkRevokedReason } from "../../shared/report-schema";
import type { Database } from "../db";
import { ReportNotFoundError } from "../db/errors";
import { report, reportAccessCode, reportLink, reportSession } from "../db/schema/reports";
import { hashToken, newLinkToken } from "./secrets";

const DIA_MS = 86_400_000;

export interface IssuedLink {
  id: string;
  /** Token en claro: solo existe aquí, en la respuesta de quien lo emite. En la base queda su SHA-256. */
  token: string;
  expiresAt: Date;
}

export interface LinkOwner {
  linkId: string;
  workspaceId: string;
  reportId: string;
  expiresAt: Date;
}

/**
 * Emite un enlace nuevo para un informe. En una sola transacción y con el informe bloqueado: revoca el activo
 * como `regenerado`, revoca las sesiones de ese enlace e inserta el nuevo con caducidad a 90 días. El bloqueo hace
 * que dos regeneraciones simultáneas se encadenen y quede un único enlace activo.
 */
export async function issueLink(db: Database, input: { workspaceId: string; reportId: string; now?: Date }): Promise<IssuedLink> {
  const ahora = input.now ?? new Date();
  const token = newLinkToken();
  const expiresAt = new Date(ahora.getTime() + REPORT_LINK_VALID_DAYS * DIA_MS);
  return db.transaction(async (tx) => {
    const [informe] = await tx
      .select({ id: report.id })
      .from(report)
      .where(and(eq(report.workspaceId, input.workspaceId), eq(report.id, input.reportId)))
      .for("update");
    if (!informe) throw new ReportNotFoundError();
    await revokeActive(tx, input.workspaceId, input.reportId, "regenerado", ahora);
    const [fila] = await tx
      .insert(reportLink)
      .values({ workspaceId: input.workspaceId, reportId: input.reportId, tokenHash: hashToken(token), expiresAt })
      .returning({ id: reportLink.id });
    return { id: fila!.id, token, expiresAt };
  });
}

/** Revoca el enlace activo del informe y sus sesiones. Devuelve si había uno. */
export async function revokeLink(db: Database, input: { workspaceId: string; reportId: string; now?: Date }): Promise<boolean> {
  const ahora = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const [informe] = await tx
      .select({ id: report.id })
      .from(report)
      .where(and(eq(report.workspaceId, input.workspaceId), eq(report.id, input.reportId)))
      .for("update");
    if (!informe) throw new ReportNotFoundError();
    return revokeActive(tx, input.workspaceId, input.reportId, "revocado", ahora);
  });
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function revokeActive(tx: Tx, workspaceId: string, reportId: string, motivo: ReportLinkRevokedReason, ahora: Date): Promise<boolean> {
  const revocados = await tx
    .update(reportLink)
    .set({ revokedAt: ahora, revokedReason: motivo })
    .where(and(eq(reportLink.workspaceId, workspaceId), eq(reportLink.reportId, reportId), isNull(reportLink.revokedAt)))
    .returning({ id: reportLink.id });
  for (const { id } of revocados) {
    await tx
      .update(reportSession)
      .set({ revokedAt: ahora })
      .where(and(eq(reportSession.workspaceId, workspaceId), eq(reportSession.linkId, id), isNull(reportSession.revokedAt)));
  }
  return revocados.length > 0;
}

/**
 * Resuelve un token de enlace. Solo devuelve el enlace si existe, no está revocado y no ha caducado; el instante
 * de caducidad ya no vale. El token no lleva espacio de trabajo: el espacio sale del propio enlace.
 */
export async function resolveLink(db: Database, token: string, ahora: Date = new Date()): Promise<LinkOwner | undefined> {
  if (typeof token !== "string" || token.length < 20 || token.length > 128) return undefined;
  const [fila] = await db
    .select({ linkId: reportLink.id, workspaceId: reportLink.workspaceId, reportId: reportLink.reportId, expiresAt: reportLink.expiresAt })
    .from(reportLink)
    .where(and(eq(reportLink.tokenHash, hashToken(token)), isNull(reportLink.revokedAt)));
  if (!fila || fila.expiresAt.getTime() <= ahora.getTime()) return undefined;
  return fila;
}

/** Estado del enlace activo de un informe, sin el token. */
export async function activeLinkInfo(db: Database, workspaceId: string, reportId: string, ahora: Date = new Date()) {
  const [fila] = await db
    .select({ id: reportLink.id, createdAt: reportLink.createdAt, expiresAt: reportLink.expiresAt })
    .from(reportLink)
    .where(and(eq(reportLink.workspaceId, workspaceId), eq(reportLink.reportId, reportId), isNull(reportLink.revokedAt)));
  if (!fila || fila.expiresAt.getTime() <= ahora.getTime()) return undefined;
  return fila;
}

/**
 * Purga sesiones y códigos que ya no sirven (caducados o revocados hace más de 7 días). Los enlaces no se borran:
 * quedan revocados o caducados como registro.
 */
export async function purgeReportAccess(db: Database, ahora: Date = new Date()): Promise<{ sesiones: number; codigos: number }> {
  const limite = new Date(ahora.getTime() - REPORT_PURGE_AFTER_DAYS * DIA_MS);
  const sesiones = await db
    .delete(reportSession)
    .where(sql`${reportSession.expiresAt} < ${limite} or ${reportSession.revokedAt} < ${limite}`)
    .returning({ id: reportSession.id });
  const codigos = await db.delete(reportAccessCode).where(lt(reportAccessCode.expiresAt, limite)).returning({ id: reportAccessCode.id });
  return { sesiones: sesiones.length, codigos: codigos.length };
}
