import { and, eq, lt, or, sql } from "drizzle-orm";
import type { Logger } from "pino";
import type { ReportPeriod } from "../../shared/report-schema";
import { getResendClient, type ResendDeps } from "../connectors/resend/account";
import { ResendError } from "../connectors/resend/client";
import { ConnectorInactiveError } from "../connectors/connector";
import { mensajeSinContacto, resolveReportContact } from "../connectors/crmdev/contact";
import type { CrmdevDeps } from "../connectors/crmdev/account";
import type { Keyring } from "../crypto/keyring";
import type { Database } from "../db";
import { report, reportDelivery, reportRecipientState } from "../db/schema/reports";
import { getLogger } from "../logger";
import { periodRange } from "./compose";
import { destinatarioDeCorreo } from "../mail/destinatario";
import { buildReportEmail } from "./email-template";
import { ensureLink } from "./links";

/** Una fila `enviando` más vieja que esto (igual al plazo de la cola, 300 s) se considera un proceso muerto y puede retomarse con la misma clave. */
const RETOMAR_TRAS_MS = 5 * 60_000;
/** Una fila `enviando` más vieja que esto pasa a `incierto`: Resend ya no respeta la clave de idempotencia. */
const INCIERTO_TRAS_MS = 23 * 3_600_000;
export const DELIVERY_MAX_ATTEMPTS = 3;

export interface DeliverDeps {
  db: Database;
  keyring: () => Keyring;
  crmdev: CrmdevDeps;
  resend: ResendDeps;
  /** Origen público de Atalaya, sin barra final (`https://atalaya.ejemplo.com`). */
  publicOrigin: string;
  /** Marca del espacio (nombre y logo como `data:`); sin ella, Atalaya sin logo. */
  marca?: (workspaceId: string) => Promise<{ nombre: string; logo: string | null } | undefined>;
  /** Genera el resumen por IA del informe antes de enviarlo. Nunca debe lanzar: sin resumen el informe sale igual. */
  resumen?: (input: { workspaceId: string; reportId: string }) => Promise<void>;
  now?: () => Date;
  logger?: Logger;
}

export type DeliverOutcome = "enviado" | "omitido" | "sin_destinatario" | "fallido";

/**
 * Envía un informe planificado. Pasos: toma la fila (solo desde `pendiente` o `fallido`, o `enviando` abandonada);
 * lee el contacto de CRMDev; reutiliza o emite el enlace (el token se deriva del id con una subclave del llavero, así que se puede recomputar;
 * reutiliza el enlace si le quedan más de 14 días y, si no, lo regenera); envía con la clave `report-delivery-<id>` y guarda el resultado.
 * Un error transitorio deja la fila en `fallido` y se relanza para que la cola reintente; uno definitivo no.
 */
export async function deliverReport(deps: DeliverDeps, input: { workspaceId: string; deliveryId: string }): Promise<DeliverOutcome> {
  const logger = deps.logger ?? getLogger();
  const ahora = (deps.now ?? (() => new Date()))();
  const { workspaceId, deliveryId } = input;
  const cuenta = { evento: "informe.envio", espacio: workspaceId, envioId: deliveryId };
  const porId = and(eq(reportDelivery.workspaceId, workspaceId), eq(reportDelivery.id, deliveryId));

  const [envio] = await deps.db
    .update(reportDelivery)
    .set({ status: "enviando", attempts: sql`${reportDelivery.attempts} + 1`, startedAt: ahora, errorCode: null })
    .where(
      and(
        porId,
        lt(reportDelivery.attempts, DELIVERY_MAX_ATTEMPTS),
        or(sql`${reportDelivery.status} in ('pendiente', 'fallido')`, and(eq(reportDelivery.status, "enviando"), lt(reportDelivery.startedAt, new Date(ahora.getTime() - RETOMAR_TRAS_MS)))),
      ),
    )
    .returning({ reportId: reportDelivery.reportId });
  if (!envio) return "omitido";

  const terminar = async (status: "enviado" | "sin_destinatario" | "fallido", extra: { errorCode?: string; recipientHash?: string; providerMessageId?: string } = {}) => {
    await deps.db
      .update(reportDelivery)
      .set({ status, errorCode: extra.errorCode ?? null, recipientHash: extra.recipientHash, providerMessageId: extra.providerMessageId, sentAt: status === "enviado" ? ahora : null })
      .where(porId);
  };

  const [informe] = await deps.db
    .select({ siteId: report.siteId, name: report.name, period: report.period, active: report.active, aiSummary: report.aiSummary })
    .from(report)
    .where(and(eq(report.workspaceId, workspaceId), eq(report.id, envio.reportId)));
  if (!informe || !informe.active) {
    await terminar("fallido", { errorCode: "informe_inactivo" });
    return "fallido";
  }

  let contacto;
  try {
    contacto = await resolveReportContact(deps.crmdev, deps.keyring, { workspaceId, siteId: informe.siteId });
  } catch (error) {
    return fallo(error, "crmdev_apagado", "crmdev_no_disponible");
  }
  if (!contacto.ok) {
    await terminar("sin_destinatario", { errorCode: contacto.motivo });
    logger.warn({ ...cuenta, motivo: contacto.motivo }, mensajeSinContacto(contacto.motivo));
    return "sin_destinatario";
  }

  // La huella del contacto vigente se guarda en cada envío: si el contacto cambia, las sesiones del anterior caen ya.
  await deps.db
    .insert(reportRecipientState)
    .values({ reportId: envio.reportId, workspaceId, recipientHash: contacto.huella, checkedAt: ahora })
    .onConflictDoUpdate({ target: reportRecipientState.reportId, set: { recipientHash: contacto.huella, checkedAt: ahora } });

  // Sin cuenta de Resend activa no se emite enlace ni se hace ninguna petición.
  let cliente;
  try {
    cliente = await getResendClient(deps.resend, workspaceId);
  } catch (error) {
    return fallo(error, "resend_apagado", "resend_no_disponible");
  }

  if (informe.aiSummary) await deps.resumen?.({ workspaceId, reportId: envio.reportId });

  const enlace = await ensureLink(deps.db, { workspaceId, reportId: envio.reportId, keyring: deps.keyring, now: ahora });
  const marca = await deps.marca?.(workspaceId);
  const correo = buildReportEmail({
    marca: marca?.nombre || "Atalaya",
    logo: marca?.logo,
    informe: informe.name,
    periodo: periodRange(informe.period as ReportPeriod, ahora),
    enlace: `${deps.publicOrigin}/informe/${enlace.token}`,
  });
  try {
    const { id } = await cliente.send({ to: destinatarioDeCorreo(contacto.correo, logger, { informe: envio.reportId }), ...correo, idempotencyKey: `report-delivery-${deliveryId}` });
    await terminar("enviado", { recipientHash: contacto.huella, providerMessageId: id });
    logger.info({ ...cuenta, enlace: enlace.id }, "Informe enviado");
    return "enviado";
  } catch (error) {
    return fallo(error, "resend_apagado", "resend_no_disponible", contacto.huella);
  }

  async function fallo(error: unknown, apagado: string, otro: string, huella?: string): Promise<DeliverOutcome> {
    const inactivo = error instanceof ConnectorInactiveError;
    const resend = error instanceof ResendError ? error : undefined;
    const codigo = inactivo ? apagado : (resend?.code ?? otro);
    await terminar("fallido", { errorCode: codigo, recipientHash: huella });
    logger.error({ ...cuenta, codigo, err: error instanceof Error ? { name: error.name, message: error.message } : undefined }, "Envío del informe fallido");
    // Transitorio (red, 429, 5xx): la cola reintenta con la misma clave. Definitivo o apagado: no.
    if (!inactivo && (resend ? resend.transient : true)) throw error;
    return "fallido";
  }
}

/** Pasa a `incierto` los envíos que llevan más de 23 horas en `enviando`: no se reintentan solos. Devuelve cuántos. */
export async function markStaleDeliveries(db: Database, ahora: Date = new Date()): Promise<number> {
  const filas = await db
    .update(reportDelivery)
    .set({ status: "incierto" })
    .where(and(eq(reportDelivery.status, "enviando"), lt(reportDelivery.startedAt, new Date(ahora.getTime() - INCIERTO_TRAS_MS))))
    .returning({ id: reportDelivery.id });
  return filas.length;
}
