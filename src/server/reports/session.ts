import { and, eq, gt, isNull } from "drizzle-orm";
import { REPORT_SESSION_DAYS } from "../../shared/report-schema";
import type { Database } from "../db";
import { reportLink, reportRecipientState, reportSession } from "../db/schema/reports";
import { hashToken, newSessionToken, sameHash } from "./secrets";

export const REPORT_SESSION_COOKIE = "atalaya_informe";
export const REPORT_COOKIE_PATH = "/informe";

const DIA_MS = 86_400_000;

export interface ReportSessionInfo {
  sessionId: string;
  linkId: string;
  workspaceId: string;
  reportId: string;
  expiresAt: Date;
}

/** Abre una sesión de 7 días, sin renovación. En la base solo queda el hash del valor de la cookie. */
export async function openReportSession(
  db: Database,
  input: { workspaceId: string; linkId: string; recipientHash: string; now?: Date },
): Promise<{ token: string; expiresAt: Date }> {
  const ahora = input.now ?? new Date();
  const token = newSessionToken();
  const expiresAt = new Date(ahora.getTime() + REPORT_SESSION_DAYS * DIA_MS);
  await db.insert(reportSession).values({ workspaceId: input.workspaceId, linkId: input.linkId, tokenHash: hashToken(token), recipientHash: input.recipientHash, expiresAt });
  return { token, expiresAt };
}

/**
 * Valida el valor de la cookie del informe: sesión viva, enlace activo y la misma huella de contacto que la vigente
 * del informe. Si el contacto cambió, la sesión deja de valer. Devuelve `undefined` ante cualquier fallo, sin distinguir causas.
 */
export async function validateReportSession(db: Database, valor: string | undefined, ahora: Date = new Date()): Promise<ReportSessionInfo | undefined> {
  if (!valor || valor.length > 200) return undefined;
  const [fila] = await db
    .select({
      sessionId: reportSession.id,
      linkId: reportSession.linkId,
      workspaceId: reportSession.workspaceId,
      reportId: reportLink.reportId,
      expiresAt: reportSession.expiresAt,
      sessionHash: reportSession.recipientHash,
      currentHash: reportRecipientState.recipientHash,
    })
    .from(reportSession)
    .innerJoin(reportLink, and(eq(reportLink.id, reportSession.linkId), eq(reportLink.workspaceId, reportSession.workspaceId)))
    .leftJoin(reportRecipientState, and(eq(reportRecipientState.reportId, reportLink.reportId), eq(reportRecipientState.workspaceId, reportLink.workspaceId)))
    .where(
      and(
        eq(reportSession.tokenHash, hashToken(valor)),
        isNull(reportSession.revokedAt),
        gt(reportSession.expiresAt, ahora),
        isNull(reportLink.revokedAt),
        gt(reportLink.expiresAt, ahora),
      ),
    )
    .limit(1);
  if (!fila || !fila.currentHash || !sameHash(fila.sessionHash, fila.currentHash)) return undefined;
  return { sessionId: fila.sessionId, linkId: fila.linkId, workspaceId: fila.workspaceId, reportId: fila.reportId, expiresAt: fila.expiresAt };
}

/** Cierra la sesión de la persona (salir). */
export async function closeReportSession(db: Database, valor: string, ahora: Date = new Date()): Promise<void> {
  await db.update(reportSession).set({ revokedAt: ahora }).where(and(eq(reportSession.tokenHash, hashToken(valor)), isNull(reportSession.revokedAt)));
}

/** Cabecera `Set-Cookie` de la sesión del informe. */
export function sessionCookie(token: string, expiresAt: Date, ahora: Date = new Date()): string {
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - ahora.getTime()) / 1000));
  return `${REPORT_SESSION_COOKIE}=${token}; Path=${REPORT_COOKIE_PATH}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

export const clearSessionCookie = (): string => `${REPORT_SESSION_COOKIE}=; Path=${REPORT_COOKIE_PATH}; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

/** Lee solo la cookie del informe de una cabecera `Cookie`; cualquier otra (Better Auth incluida) se ignora. */
export function readSessionCookie(cabecera: string | null | undefined): string | undefined {
  if (!cabecera) return undefined;
  for (const parte of cabecera.split(";")) {
    const i = parte.indexOf("=");
    if (i > 0 && parte.slice(0, i).trim() === REPORT_SESSION_COOKIE) return parte.slice(i + 1).trim();
  }
  return undefined;
}
