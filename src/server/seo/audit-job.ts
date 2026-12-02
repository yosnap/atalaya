import { and, eq } from "drizzle-orm";
import { SEO_AUDIT_ACTIVE_STATUSES } from "../../shared/seo";
import { TransientError } from "../connectors/source-reader";
import { isModuleActive } from "../db";
import { seoAudit } from "../db/schema/seo";
import { createOnPageClient } from "../sources/dataforseo/on-page";
import type { JobContext } from "../worker/jobs";
import { BudgetExceededError, createSeoBudget } from "./budget";
import { applyAuditIssues } from "./issue-store";
import { analyzeAudit } from "./issues";
import { estimateAuditUsd } from "./prices";

/** Pasado este tiempo desde la solicitud sin recuperar la tarea de rastreo, la auditoría se da por fallida. */
export const AUDIT_LAUNCH_GRACE_MS = 3 * 60 * 60 * 1000;
/** Un rastreo que no termina en este tiempo se da por caducado. */
export const AUDIT_CRAWL_TTL_MS = 6 * 60 * 60 * 1000;

export type AuditStepResult = "esperar" | "terminada" | "fallida" | "cancelada_por_presupuesto" | "omitida";

const ACTIVAS: readonly string[] = SEO_AUDIT_ACTIVE_STATUSES;

/**
 * Avanza una auditoría un paso según su estado y devuelve qué ha pasado: `esperar` pide volver a llamarla más tarde
 * (quien programa los trabajos la vuelve a encolar). Idempotente: sin `provider_task_id` pero con reserva de gasto
 * no repite `task_post` (primero busca la tarea por su etiqueta); una auditoría ya cerrada se omite.
 * El dominio rastreado sale siempre de la web guardada, nunca de la entrada del usuario.
 */
export async function runAuditStep(carga: { workspaceId: string; siteId: string; auditId: string }, contexto: JobContext, now: () => Date = () => new Date()): Promise<AuditStepResult> {
  const { db, logger } = contexto;
  const { workspaceId, siteId, auditId } = carga;
  const base = { evento: "seo.auditoria", espacio: workspaceId, siteId, auditId };
  const donde = and(eq(seoAudit.workspaceId, workspaceId), eq(seoAudit.siteId, siteId), eq(seoAudit.id, auditId));
  const [auditoria] = await db.select().from(seoAudit).where(donde);
  if (!auditoria) {
    logger.warn({ ...base, causa: "auditoria-inexistente" }, "Auditoría descartada: no existe en el espacio");
    return "omitida";
  }
  if (!ACTIVAS.includes(auditoria.status)) return "omitida";
  const data = contexto.getData(workspaceId);
  const web = await data.sites.get(siteId);
  const budget = createSeoBudget({ db, workspaceId, logger, now });
  const cliente = createOnPageClient({ db, getData: contexto.getData, transport: contexto.transport, logger, now });
  const alcance = { workspaceId, siteId };
  const cerrar = async (estado: "fallida" | "cancelada_por_presupuesto", codigo: string): Promise<AuditStepResult> => {
    await db.update(seoAudit).set({ status: estado, errorCode: codigo, finishedAt: now() }).where(donde);
    logger.warn({ ...base, estado, codigo }, "Auditoría cerrada sin resultado");
    return estado;
  };

  if (!web) return cerrar("fallida", "web_inexistente");
  if (!(await isModuleActive(db, { workspaceId, siteId, module: "seo" }))) {
    logger.info({ ...base, causa: "modulo-apagado" }, "Auditoría pospuesta: el módulo SEO está apagado");
    return "esperar";
  }
  const edad = now().getTime() - auditoria.requestedAt.getTime();

  if (auditoria.status === "solicitada") {
    let taskId = auditoria.providerTaskId ?? undefined;
    if (!taskId && (await budget.hasCommittedReference(auditId))) {
      // Una reserva sin tarea guardada: el lanzamiento pudo hacerse y perderse la respuesta. No se repite el pago.
      taskId = await cliente.findReadyTask(alcance, auditId);
      if (!taskId) {
        if (edad > AUDIT_LAUNCH_GRACE_MS) return cerrar("fallida", "lanzamiento_sin_confirmar");
        throw new TransientError("El lanzamiento anterior de la auditoría aún no aparece en DataForSEO.");
      }
    } else if (!taskId) {
      let permiso;
      try {
        permiso = await budget.reserveSpend({ siteId, kind: "auditoria", referenceId: auditId, estimatedUsd: estimateAuditUsd(auditoria.maxPages, auditoria.javascript) });
      } catch (error) {
        if (error instanceof BudgetExceededError) return cerrar("cancelada_por_presupuesto", "presupuesto_agotado");
        throw error;
      }
      try {
        const creada = await cliente.postTask(alcance, { auditId, domain: web.domain, maxPages: auditoria.maxPages, javascript: auditoria.javascript }, permiso);
        taskId = creada.taskId;
        await db.update(seoAudit).set({ costUsd: creada.costUsd.toFixed(6) }).where(donde);
      } catch (error) {
        // Rechazada o sin salir: no hay cobro y se libera. Un fallo transitorio es ambiguo (la tarea pudo crearse):
        // la reserva se mantiene y el siguiente intento recupera la tarea por su etiqueta en lugar de pagar otra vez.
        if (!(error instanceof TransientError)) await budget.releaseSpend(permiso).catch(() => undefined);
        throw error;
      }
    }
    await db.update(seoAudit).set({ providerTaskId: taskId, status: "rastreando" }).where(donde);
    logger.info({ ...base, taskId }, "Auditoría lanzada");
    return "esperar";
  }

  const taskId = auditoria.providerTaskId;
  if (!taskId) return cerrar("fallida", "sin_tarea");
  if (edad > AUDIT_CRAWL_TTL_MS && auditoria.status === "rastreando") {
    // El rastreo pudo cobrarse: se confirma lo reservado en lugar de liberarlo.
    await budget.settleByReference(auditId, Number(auditoria.costUsd));
    return cerrar("fallida", "rastreo_caducado");
  }
  if (auditoria.status === "rastreando") {
    const resumen = await cliente.summary(alcance, taskId);
    if (!resumen.finished) return "esperar";
    await db.update(seoAudit).set({ status: "procesando", pagesCrawled: resumen.pagesCrawled }).where(donde);
  }

  const { pages, costUsd } = await cliente.readPages(alcance, taskId, auditoria.maxPages);
  const analisis = analyzeAudit(siteId, pages, logger);
  const coste = Number(auditoria.costUsd) + costUsd;
  const resultado = await applyAuditIssues(db, { workspaceId, siteId, auditId }, analisis, now());
  await db.update(seoAudit).set({ status: "terminada", pagesCrawled: analisis.pages, healthScore: analisis.healthScore, costUsd: coste.toFixed(6), finishedAt: now(), errorCode: null }).where(donde);
  await budget.settleByReference(auditId, coste);
  logger.info({ ...base, paginas: analisis.pages, problemas: resultado, costeUsd: coste }, "Auditoría terminada");
  return "terminada";
}
