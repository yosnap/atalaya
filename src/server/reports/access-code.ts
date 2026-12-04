import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import type { Logger } from "pino";
import { REPORT_CODE_MAX_ATTEMPTS, REPORT_CODE_MINUTES } from "../../shared/report-schema";
import type { Keyring } from "../crypto/keyring";
import { resolveReportContact } from "../connectors/crmdev/contact";
import { getResendClient, type ResendDeps } from "../connectors/resend/account";
import { buildAccessCodeEmail } from "./email-template";
import type { CrmdevDeps } from "../connectors/crmdev/account";
import type { Database } from "../db";
import { reportAccessCode, reportRecipientState } from "../db/schema/reports";
import { REPORT_CODE_IP_LIMITS, REPORT_CODE_LINK_LIMITS, REPORT_VERIFY_IP_LIMITS, REPORT_VERIFY_LINK_LIMITS, type RateDecision, type RateLimiter } from "../http/rate-limiter";
import { getLogger } from "../logger";
import { destinatarioDeCorreo } from "../mail/destinatario";
import { resolveLink } from "./links";
import { hashCode, hashToken, isWellFormedCode, newAccessCode, normalizeCode, verifyCode } from "./secrets";

export interface AccessCodeDeps {
  db: Database;
  keyring: () => Keyring;
  crmdev: CrmdevDeps;
  resend: ResendDeps;
  limiter: RateLimiter;
  /** Marca del espacio (nombre y logo como `data:`) para el correo. Sin ella, Atalaya sin logo. */
  marca?: (workspaceId: string) => Promise<{ nombre: string; logo: string | null } | undefined>;
  now?: () => Date;
  logger?: Logger;
}

export type RequestCodeResult = { ok: true } | { ok: false; motivo: "limite"; retryAfterSeconds: number };
export type VerifyCodeResult =
  | { ok: true; linkId: string; workspaceId: string; reportId: string; recipientHash: string }
  | { ok: false; motivo: "limite"; retryAfterSeconds: number }
  | { ok: false; motivo: "invalido" };

const limite = (d: Extract<RateDecision, { ok: false }>) => ({ ok: false as const, motivo: "limite" as const, retryAfterSeconds: d.retryAfterSeconds });

/**
 * Pide un código de acceso. La respuesta es la misma con un enlace válido, revocado o inexistente, con o sin
 * contacto; solo un límite de peticiones se distingue. El código anterior queda anulado. El correo del contacto
 * va solo en memoria: no se guarda ni se registra.
 */
export async function requestAccessCode(deps: AccessCodeDeps, token: string, ip: string): Promise<RequestCodeResult> {
  const ahora = (deps.now ?? (() => new Date()))();
  const log = deps.logger ?? getLogger();
  const huellaEnlace = hashToken(String(token)).slice(0, 32);
  const porIp = await deps.limiter.consume(`informe-codigo-ip:${ip}`, REPORT_CODE_IP_LIMITS);
  if (!porIp.ok) return limite(porIp);
  const porEnlace = await deps.limiter.consume(`informe-codigo-enlace:${huellaEnlace}`, REPORT_CODE_LINK_LIMITS);
  if (!porEnlace.ok) return limite(porEnlace);

  const enlace = await resolveLink(deps.db, token, ahora);
  if (!enlace) return { ok: true };
  try {
    const data = deps.crmdev.getData(enlace.workspaceId);
    const informe = await data.reports.get(enlace.reportId);
    if (!informe?.active) return { ok: true };
    const contacto = await resolveReportContact(deps.crmdev, deps.keyring, { workspaceId: enlace.workspaceId, siteId: informe.siteId });
    if (!contacto.ok) {
      log.warn({ evento: "informe.codigo.sin_contacto", linkId: enlace.linkId, motivo: contacto.motivo }, "No se pudo enviar el código: sin contacto");
      return { ok: true };
    }
    const codigo = newAccessCode();
    const caduca = new Date(ahora.getTime() + REPORT_CODE_MINUTES * 60_000);
    const idCodigo = await deps.db.transaction(async (tx) => {
      await tx
        .update(reportAccessCode)
        .set({ consumedAt: ahora })
        .where(and(eq(reportAccessCode.linkId, enlace.linkId), eq(reportAccessCode.workspaceId, enlace.workspaceId), isNull(reportAccessCode.consumedAt)));
      const [nuevo] = await tx
        .insert(reportAccessCode)
        .values({ workspaceId: enlace.workspaceId, linkId: enlace.linkId, codeHash: hashCode(deps.keyring, enlace.linkId, codigo), recipientHash: contacto.huella, expiresAt: caduca })
        .returning({ id: reportAccessCode.id });
      await tx
        .insert(reportRecipientState)
        .values({ reportId: enlace.reportId, workspaceId: enlace.workspaceId, recipientHash: contacto.huella, checkedAt: ahora })
        .onConflictDoUpdate({ target: reportRecipientState.reportId, set: { recipientHash: contacto.huella, checkedAt: ahora } });
      return nuevo!.id;
    });
    const marca = await deps.marca?.(enlace.workspaceId).catch(() => undefined);
    const correo = buildAccessCodeEmail({ marca: marca?.nombre || "Atalaya", codigo, minutos: REPORT_CODE_MINUTES, logo: marca?.logo ?? null });
    const resend = await getResendClient(deps.resend, enlace.workspaceId);
    await resend.send({ to: destinatarioDeCorreo(contacto.correo, log, { enlace: enlace.linkId }), ...correo, idempotencyKey: `report-code-${idCodigo}` });
  } catch (error) {
    log.warn({ evento: "informe.codigo.fallo", linkId: enlace.linkId, tipo: error instanceof Error ? error.name : "desconocido" }, "No se pudo enviar el código de acceso");
  }
  return { ok: true };
}

/**
 * Verifica un código. Cada intento se cuenta antes de comparar (5 por código; el sexto se rechaza aunque sea
 * correcto) y el consumo es atómico: con dos verificaciones simultáneas del mismo código, solo una gana.
 */
export async function verifyAccessCode(deps: AccessCodeDeps, token: string, entrada: string, ip: string): Promise<VerifyCodeResult> {
  const ahora = (deps.now ?? (() => new Date()))();
  const log = deps.logger ?? getLogger();
  const porIp = await deps.limiter.consume(`informe-verificar-ip:${ip}`, REPORT_VERIFY_IP_LIMITS);
  if (!porIp.ok) return limite(porIp);
  const porEnlace = await deps.limiter.consume(`informe-verificar-enlace:${hashToken(String(token)).slice(0, 32)}`, REPORT_VERIFY_LINK_LIMITS);
  if (!porEnlace.ok) return limite(porEnlace);

  const enlace = await resolveLink(deps.db, token, ahora);
  const codigo = normalizeCode(String(entrada));
  if (!enlace || !isWellFormedCode(codigo)) return { ok: false, motivo: "invalido" };

  const [vivo] = await deps.db
    .select({ id: reportAccessCode.id })
    .from(reportAccessCode)
    .where(and(eq(reportAccessCode.linkId, enlace.linkId), eq(reportAccessCode.workspaceId, enlace.workspaceId), isNull(reportAccessCode.consumedAt), gt(reportAccessCode.expiresAt, ahora), lt(reportAccessCode.attempts, REPORT_CODE_MAX_ATTEMPTS)))
    .orderBy(desc(reportAccessCode.createdAt))
    .limit(1);
  if (!vivo) return { ok: false, motivo: "invalido" };

  const [intento] = await deps.db
    .update(reportAccessCode)
    .set({ attempts: sql`${reportAccessCode.attempts} + 1` })
    .where(and(eq(reportAccessCode.id, vivo.id), eq(reportAccessCode.workspaceId, enlace.workspaceId), isNull(reportAccessCode.consumedAt), gt(reportAccessCode.expiresAt, ahora), lt(reportAccessCode.attempts, REPORT_CODE_MAX_ATTEMPTS)))
    .returning({ id: reportAccessCode.id, codeHash: reportAccessCode.codeHash, recipientHash: reportAccessCode.recipientHash });
  if (!intento || !verifyCode(deps.keyring, enlace.linkId, codigo, intento.codeHash)) {
    log.warn({ evento: "informe.codigo.incorrecto", linkId: enlace.linkId }, "Código de informe incorrecto");
    return { ok: false, motivo: "invalido" };
  }

  // El contacto de hoy debe ser el que recibió el código; si CRMDev no responde, se cierra el paso.
  try {
    const informe = await deps.crmdev.getData(enlace.workspaceId).reports.get(enlace.reportId);
    if (!informe?.active) return { ok: false, motivo: "invalido" };
    const actual = await resolveReportContact(deps.crmdev, deps.keyring, { workspaceId: enlace.workspaceId, siteId: informe.siteId });
    if (!actual.ok || actual.huella !== intento.recipientHash) return { ok: false, motivo: "invalido" };
  } catch (error) {
    log.warn({ evento: "informe.codigo.contacto_fallo", linkId: enlace.linkId, tipo: error instanceof Error ? error.name : "desconocido" }, "No se pudo comprobar el contacto al verificar el código");
    return { ok: false, motivo: "invalido" };
  }

  const [consumido] = await deps.db
    .update(reportAccessCode)
    .set({ consumedAt: ahora })
    .where(and(eq(reportAccessCode.id, intento.id), eq(reportAccessCode.workspaceId, enlace.workspaceId), isNull(reportAccessCode.consumedAt)))
    .returning({ id: reportAccessCode.id });
  if (!consumido) return { ok: false, motivo: "invalido" };
  return { ok: true, linkId: enlace.linkId, workspaceId: enlace.workspaceId, reportId: enlace.reportId, recipientHash: intento.recipientHash };
}
