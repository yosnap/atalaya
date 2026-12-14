import { and, eq } from "drizzle-orm";
import { SEO_AUDIT_ACTIVE_STATUSES } from "../../shared/seo";
import { ConnectorInactiveError } from "../connectors/connector";
import { TransientError } from "../connectors/source-reader";
import { isModuleActive } from "../db";
import { seoSiteExclusion } from "../db/schema/crawler";
import { seoAudit } from "../db/schema/seo";
import { getDataforseoCredentials } from "../sources/dataforseo/account";
import { createOnPageClient } from "../sources/dataforseo/on-page";
import { withSourceLock } from "../sync/engine";
import type { JobContext } from "../worker/jobs";
import { BudgetExceededError, DuplicateReservationError, createSeoBudget } from "./budget";
import { FeatureDisabledError } from "./feature-disabled";
import { isSafeRejection } from "./charge-outcome";
import { construirDetalle, TOPES_RASTREADOR } from "./crawler-detail";
import { guardarDetalleRastreo, podarDetalleAntiguo } from "./crawler-persist";
import { applyAuditIssues } from "./issue-store";
import { analyzeAudit } from "./issues";
import { estimateAuditUsd } from "./prices";

/** Un rastreo que no termina en este tiempo se da por caducado. */
export const AUDIT_CRAWL_TTL_MS = 6 * 60 * 60 * 1000;
/**
 * Sin `provider_task_id` solo se puede recuperar la tarea por `tasks_ready`, que lista las ya terminadas: un rastreo
 * largo todavía en curso no aparece. Por eso la gracia es la misma que la del rastreo y no una menor.
 */
export const AUDIT_LAUNCH_GRACE_MS = AUDIT_CRAWL_TTL_MS;

export type AuditStepResult = "esperar" | "terminada" | "fallida" | "cancelada_por_presupuesto" | "omitida";

const ACTIVAS: readonly string[] = SEO_AUDIT_ACTIVE_STATUSES;

/**
 * Avanza una auditoría un paso según su estado y devuelve qué ha pasado: `esperar` pide volver a llamarla más tarde
 * (quien programa los trabajos la vuelve a encolar). Idempotente: sin `provider_task_id` pero con reserva de gasto
 * no repite `task_post` (primero busca la tarea por su etiqueta); una auditoría ya cerrada se omite.
 * Todo el paso va bajo un cerrojo por auditoría: dos ejecuciones solapadas (por caducidad del trabajo o por pasar de
 * una cola a otra) se esperan entre sí y la segunda ve el estado ya avanzado. La base lo refuerza con un índice único
 * sobre la reserva viva de la referencia.
 * El dominio rastreado sale siempre de la web guardada, nunca de la entrada del usuario.
 */
export async function runAuditStep(carga: { workspaceId: string; siteId: string; auditId: string }, contexto: JobContext, now: () => Date = () => new Date()): Promise<AuditStepResult> {
  return withSourceLock(contexto.db, `seo:auditoria:${carga.workspaceId}:${carga.auditId}`, () => avanzarAuditoria(carga, contexto, now));
}

async function avanzarAuditoria(carga: { workspaceId: string; siteId: string; auditId: string }, contexto: JobContext, now: () => Date): Promise<AuditStepResult> {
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
  const estimado = estimateAuditUsd(auditoria.maxPages, auditoria.javascript);
  /**
   * Cierra la auditoría y deja la reserva de gasto en un estado final. Con `cobroPosible` se confirma (lo ya cobrado
   * o que pudo cobrarse cuenta como gastado); sin él se libera. Una reserva que no existe no es un error.
   */
  const cerrar = async (estado: "fallida" | "cancelada_por_presupuesto", codigo: string, cobroPosible = false): Promise<AuditStepResult> => {
    if (cobroPosible) await budget.settleByReference(auditId, Number(auditoria.costUsd) > 0 ? Number(auditoria.costUsd) : estimado);
    else await budget.releaseByReference(auditId);
    await db.update(seoAudit).set({ status: estado, errorCode: codigo, finishedAt: now() }).where(donde);
    logger.warn({ ...base, estado, codigo }, "Auditoría cerrada sin resultado");
    return estado;
  };
  const hayReserva = () => budget.hasCommittedReference(auditId);
  const edad = now().getTime() - auditoria.requestedAt.getTime();
  // La TTL del rastreo se cuenta desde que el rastreo se lanzó de verdad, no desde la solicitud: una auditoría
  // encolada mientras el trabajador estaba parado no nace muerta al arrancar.
  const edadRastreo = now().getTime() - (auditoria.crawlingSince ?? auditoria.requestedAt).getTime();

  if (!web) return cerrar("fallida", "web_inexistente");
  if (!(await isModuleActive(db, { workspaceId, siteId, module: "seo" }))) {
    // Apagado el módulo no se lee nada: la auditoría queda cerrada con su motivo en lugar de reencolarse cada minuto.
    logger.info({ ...base, causa: "modulo-apagado" }, "Auditoría cerrada: el módulo SEO está apagado");
    return cerrar("fallida", "modulo_apagado", await hayReserva());
  }
  try {
    await getDataforseoCredentials({ db, getData: contexto.getData, transport: contexto.transport, logger, now }, workspaceId);
  } catch (error) {
    if (!(error instanceof ConnectorInactiveError)) throw error;
    logger.warn({ ...base, causa: "sin-cuenta" }, "Auditoría cerrada: no hay una cuenta activa de DataForSEO");
    return cerrar("fallida", "sin_cuenta", await hayReserva());
  }

  // Apagar la función solo corta el lanzamiento (la reserva de gasto de abajo). Una auditoría que ya tiene tarea en el
  // proveedor se sigue consultando y se confirma hasta el final: ya está pagada y descartarla perdería el resultado.
  if (auditoria.status === "solicitada") {
    let taskId = auditoria.providerTaskId ?? undefined;
    if (!taskId && (await hayReserva())) {
      // Una reserva sin tarea guardada: el lanzamiento pudo hacerse y perderse la respuesta. No se repite el pago.
      taskId = await cliente.findReadyTask(alcance, auditId);
      if (!taskId) {
        if (edad > AUDIT_LAUNCH_GRACE_MS) return cerrar("fallida", "lanzamiento_sin_confirmar", true);
        throw new TransientError("El lanzamiento anterior de la auditoría aún no aparece en DataForSEO.");
      }
    } else if (!taskId) {
      let permiso;
      try {
        permiso = await budget.reserveSpend({ siteId, kind: "auditoria", feature: "auditoria", referenceId: auditId, estimatedUsd: estimado });
      } catch (error) {
        if (error instanceof FeatureDisabledError) return cerrar("fallida", "funcion_apagada");
        if (error instanceof BudgetExceededError) return cerrar("cancelada_por_presupuesto", "presupuesto_agotado");
        if (error instanceof DuplicateReservationError) throw new TransientError("Otra ejecución ya reservó el gasto de esta auditoría.");
        throw error;
      }
      try {
        const creada = await cliente.postTask(alcance, { auditId, domain: web.domain, maxPages: auditoria.maxPages, javascript: auditoria.javascript }, permiso);
        taskId = creada.taskId;
        await db.update(seoAudit).set({ costUsd: creada.costUsd.toFixed(6) }).where(donde);
      } catch (error) {
        // Solo un rechazo seguro (no salió o el proveedor la rechazó) libera. Cualquier otro fallo es ambiguo (la tarea
        // pudo crearse y cobrarse): la reserva se mantiene y el siguiente intento recupera la tarea por su etiqueta.
        if (isSafeRejection(error)) await budget.releaseSpend(permiso).catch(() => undefined);
        else logger.error({ ...base, evento: "seo.auditoria.cobro_ambiguo", causa: error instanceof Error ? error.name : "desconocida" }, "Auditoría: fallo tras enviar task_post, la reserva se mantiene");
        throw error;
      }
    }
    await db.update(seoAudit).set({ providerTaskId: taskId, status: "rastreando", crawlingSince: now() }).where(donde);
    logger.info({ ...base, taskId }, "Auditoría lanzada");
    return "esperar";
  }

  const taskId = auditoria.providerTaskId;
  if (!taskId) return cerrar("fallida", "sin_tarea", await hayReserva());
  if (auditoria.status === "rastreando") {
    const resumen = await cliente.summary(alcance, taskId);
    if (!resumen.finished) {
      // Pasado el tiempo máximo se da por caducado; el rastreo pudo cobrarse, así que se confirma lo reservado.
      if (edadRastreo > AUDIT_CRAWL_TTL_MS) return cerrar("fallida", "rastreo_caducado", true);
      return "esperar";
    }
    await db.update(seoAudit).set({ status: "procesando", pagesCrawled: resumen.pagesCrawled }).where(donde);
  }

  const { pages, costUsd: costePaginas } = await cliente.readPages(alcance, taskId, auditoria.maxPages);
  const analisis = analyzeAudit(siteId, pages, logger);
  // Enlaces e imágenes: cada fuente falla por separado y un fallo no invalida las páginas ya leídas.
  let costUsd = costePaginas;
  let incompleto = false;
  const leerDetalle = async (endpoint: "links" | "resources", max: number): Promise<unknown[]> => {
    try {
      const lectura = await cliente.readDetalle(alcance, endpoint, taskId, max);
      costUsd += lectura.costUsd;
      return lectura.items;
    } catch (error) {
      if (error instanceof ConnectorInactiveError) throw error;
      incompleto = true;
      logger.error({ ...base, endpoint, taskId, causa: error instanceof Error ? error.name : "desconocida" }, "Auditoría: no se pudo leer el detalle del rastreo");
      return [];
    }
  };
  // Un reintento tras caer entre guardar el detalle y marcar la auditoría como terminada no vuelve a leer (ni a pagar) enlaces y recursos:
  // el detalle de esta misma tarea ya está guardado.
  const detalleYaGuardado = auditoria.detalleGuardadoAt !== null && auditoria.detalleGuardadoAt !== undefined;
  const enlacesCrudos = detalleYaGuardado ? [] : await leerDetalle("links", TOPES_RASTREADOR.apariciones);
  const recursosCrudos = detalleYaGuardado ? [] : await leerDetalle("resources", TOPES_RASTREADOR.destinos);
  const coste = Number(auditoria.costUsd) + costUsd;
  const reglas = await db
    .select({ pattern: seoSiteExclusion.pattern })
    .from(seoSiteExclusion)
    .where(and(eq(seoSiteExclusion.workspaceId, workspaceId), eq(seoSiteExclusion.siteId, siteId), eq(seoSiteExclusion.active, true)));
  const resultado = await applyAuditIssues(db, { workspaceId, siteId, auditId, exclusiones: reglas.map((r) => r.pattern) }, analisis, now());
  if (detalleYaGuardado) {
    logger.info({ ...base, taskId }, "Auditoría: el detalle del rastreo ya estaba guardado, no se vuelve a leer");
  } else {
    try {
      const detalle = construirDetalle({ ids: { workspaceId, siteId, auditId }, dominio: web.domain, paginas: pages, enlaces: enlacesCrudos, recursos: recursosCrudos });
      await guardarDetalleRastreo(db, { workspaceId, siteId, auditId }, detalle, now(), incompleto);
    } catch (error) {
      logger.error({ ...base, causa: error instanceof Error ? error.name : "desconocida" }, "Auditoría: no se pudo guardar el detalle del rastreo");
      await db.update(seoAudit).set({ detalleIncompleto: true }).where(donde);
    }
  }
  await db.update(seoAudit).set({ status: "terminada", pagesCrawled: analisis.pages, healthScore: analisis.healthScore, costUsd: coste.toFixed(6), finishedAt: now(), errorCode: null }).where(donde);
  await podarDetalleAntiguo(db, workspaceId, siteId).catch((error: unknown) => logger.error({ ...base, causa: error instanceof Error ? error.name : "desconocida" }, "Auditoría: no se pudo podar el detalle antiguo"));
  await budget.settleByReference(auditId, coste);
  logger.info({ ...base, paginas: analisis.pages, problemas: resultado, costeUsd: coste }, "Auditoría terminada");
  return "terminada";
}
