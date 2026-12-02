import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { Logger } from "pino";
import type { SeoCostKind } from "../../shared/seo";
import { SEO_DEFAULT_MONTHLY_BUDGET_USD } from "../../shared/seo";
import { issueSpendPermit, isIssuedSpendPermit, type SpendPermit } from "../connectors/spend-permit";
import type { Database } from "../db";
import { workspaceSetting } from "../db/schema/analytics";
import { findPgError } from "../db/errors";
import { seoCostLedger } from "../db/schema/seo";
import { getLogger } from "../logger";
import { madridMonthRange } from "./madrid-month";
import { redondearUsd } from "./prices";

/** Las reservas sin confirmar tras este tiempo se siguen contando como gastadas y se avisa en el log. */
export const STALE_RESERVATION_MS = 24 * 60 * 60 * 1000;

/** No cabe en el presupuesto del mes: no se hizo ninguna llamada. */
export class BudgetExceededError extends Error {
  constructor(readonly detail: { budgetUsd: number; committedUsd: number; requestedUsd: number }) {
    super(`No cabe en el presupuesto mensual de SEO (${detail.budgetUsd} USD): ya comprometidos ${detail.committedUsd}, se pedían ${detail.requestedUsd}.`);
    this.name = "BudgetExceededError";
  }
}

/** Ya hay una reserva abierta o confirmada con esa referencia: la llamada ya se reservó o se cobró y no se repite. */
export class DuplicateReservationError extends Error {
  constructor(readonly referenceId: string) {
    super("Ya existe una reserva de gasto viva para esta referencia.");
    this.name = "DuplicateReservationError";
  }
}

/** La reserva no existe, no es de este espacio o ya estaba cerrada. */
export class ReservationNotFoundError extends Error {
  constructor() {
    super("La reserva de gasto no existe o ya está cerrada.");
    this.name = "ReservationNotFoundError";
  }
}

export interface ReserveInput {
  siteId: string;
  kind: SeoCostKind;
  /** Id de la auditoría o clave del lote de posiciones. */
  referenceId: string;
  estimatedUsd: number;
}

export interface SeoBudgetDeps {
  db: Database;
  workspaceId: string;
  logger?: Logger;
  now?: () => Date;
}

const usd = (valor: string | null | undefined) => Number(valor ?? 0);

/**
 * Presupuesto mensual de SEO de un espacio. Todo gasto pasa por aquí: se reserva antes de la llamada
 * (con cerrojo por espacio, así dos reservas simultáneas no se pisan), se confirma con el coste real
 * y se libera si la llamada falla. El mes es el natural de Europe/Madrid.
 */
export function createSeoBudget(deps: SeoBudgetDeps) {
  const { db, workspaceId } = deps;
  const log = () => deps.logger ?? getLogger();
  const ahora = () => (deps.now ?? (() => new Date()))();

  return {
    /** Reserva el importe estimado o lanza `BudgetExceededError` sin permitir la llamada. Devuelve el permiso que exige la lista cerrada. */
    async reserveSpend(input: ReserveInput): Promise<SpendPermit> {
      if (!Number.isFinite(input.estimatedUsd) || input.estimatedUsd < 0) throw new RangeError("El importe estimado no es válido.");
      const estimado = redondearUsd(input.estimatedUsd);
      const instante = ahora();
      const { desde, hasta } = madridMonthRange(instante);
      try {
        return await db.transaction(async (tx) => {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`atalaya.seo.presupuesto:${workspaceId}`}))`);
          const [ajuste] = await tx.select({ presupuesto: workspaceSetting.seoMonthlyBudgetUsd }).from(workspaceSetting).where(eq(workspaceSetting.workspaceId, workspaceId));
          const presupuesto = ajuste ? usd(ajuste.presupuesto) : SEO_DEFAULT_MONTHLY_BUDGET_USD;
          const filas = await tx
            .select({ estado: seoCostLedger.status, estimado: seoCostLedger.estimatedUsd, real: seoCostLedger.actualUsd, creada: seoCostLedger.createdAt })
            .from(seoCostLedger)
            .where(and(eq(seoCostLedger.workspaceId, workspaceId), inArray(seoCostLedger.status, ["reservado", "confirmado"]), gte(seoCostLedger.createdAt, desde), lt(seoCostLedger.createdAt, hasta)));
          let comprometido = 0;
          let caducadas = 0;
          for (const f of filas) {
            comprometido += f.estado === "confirmado" ? usd(f.real) : usd(f.estimado);
            if (f.estado === "reservado" && instante.getTime() - f.creada.getTime() > STALE_RESERVATION_MS) caducadas += 1;
          }
          comprometido = redondearUsd(comprometido);
          if (caducadas > 0) log().warn({ evento: "seo.presupuesto.reservas_sin_confirmar", workspaceId, reservas: caducadas }, "Hay reservas de gasto sin confirmar de hace más de 24 horas; se cuentan como gastadas");
          if (presupuesto <= 0 || comprometido + estimado > presupuesto + 1e-9) {
            throw new BudgetExceededError({ budgetUsd: presupuesto, committedUsd: comprometido, requestedUsd: estimado });
          }
          const [fila] = await tx
            .insert(seoCostLedger)
            .values({ workspaceId, siteId: input.siteId, kind: input.kind, referenceId: input.referenceId, estimatedUsd: estimado.toFixed(6), createdAt: instante })
            .returning({ id: seoCostLedger.id });
          log().info({ evento: "seo.presupuesto.reservado", workspaceId, siteId: input.siteId, kind: input.kind, referenceId: input.referenceId, estimadoUsd: estimado, comprometidoUsd: comprometido, presupuestoUsd: presupuesto }, "Gasto de SEO reservado");
          return issueSpendPermit({ workspaceId, kind: input.kind, reservationId: fila!.id, estimatedUsd: estimado });
        });
      } catch (error) {
        if (error instanceof BudgetExceededError) {
          log().warn({ evento: "seo.presupuesto.rechazado", workspaceId, siteId: input.siteId, kind: input.kind, referenceId: input.referenceId, ...error.detail }, "Gasto de SEO rechazado por presupuesto");
        }
        const pg = findPgError(error);
        if (pg?.code === "23505" && pg.constraint === "seo_cost_ledger_ref_live_uq") {
          log().warn({ evento: "seo.presupuesto.reserva_duplicada", workspaceId, siteId: input.siteId, kind: input.kind, referenceId: input.referenceId }, "Segunda reserva de gasto para la misma referencia: se rechaza");
          throw new DuplicateReservationError(input.referenceId);
        }
        throw error;
      }
    },

    /** Cierra la reserva con el coste real cobrado (puede diferir del estimado). */
    async confirmSpend(permiso: SpendPermit, realUsd: number): Promise<void> {
      this.comprobarPermiso(permiso);
      if (!Number.isFinite(realUsd) || realUsd < 0) throw new RangeError("El coste real no es válido.");
      const real = redondearUsd(realUsd);
      const filas = await db
        .update(seoCostLedger)
        .set({ status: "confirmado", actualUsd: real.toFixed(6) })
        .where(and(eq(seoCostLedger.id, permiso.reservationId), eq(seoCostLedger.workspaceId, workspaceId), eq(seoCostLedger.status, "reservado")))
        .returning({ id: seoCostLedger.id });
      if (filas.length === 0) throw new ReservationNotFoundError();
      log().info({ evento: "seo.presupuesto.confirmado", workspaceId, reservationId: permiso.reservationId, estimadoUsd: permiso.estimatedUsd, realUsd: real }, "Gasto de SEO confirmado");
      if (real > permiso.estimatedUsd) log().warn({ evento: "seo.presupuesto.coste_superior", workspaceId, reservationId: permiso.reservationId, estimadoUsd: permiso.estimatedUsd, realUsd: real }, "El coste real superó lo reservado");
    },

    /** Libera la reserva cuando la llamada falló y no hubo cobro. Idempotente solo si la reserva sigue abierta. */
    async releaseSpend(permiso: SpendPermit): Promise<void> {
      this.comprobarPermiso(permiso);
      const filas = await db
        .update(seoCostLedger)
        .set({ status: "liberado" })
        .where(and(eq(seoCostLedger.id, permiso.reservationId), eq(seoCostLedger.workspaceId, workspaceId), eq(seoCostLedger.status, "reservado")))
        .returning({ id: seoCostLedger.id });
      if (filas.length === 0) throw new ReservationNotFoundError();
      log().info({ evento: "seo.presupuesto.liberado", workspaceId, reservationId: permiso.reservationId, estimadoUsd: permiso.estimatedUsd }, "Reserva de gasto de SEO liberada");
    },

    /** Gasto comprometido del mes natural de Madrid y presupuesto, para mostrarlo en la interfaz. */
    async monthSummary(): Promise<{ budgetUsd: number; committedUsd: number }> {
      const { desde, hasta } = madridMonthRange(ahora());
      const [ajuste] = await db.select({ presupuesto: workspaceSetting.seoMonthlyBudgetUsd }).from(workspaceSetting).where(eq(workspaceSetting.workspaceId, workspaceId));
      const filas = await db
        .select({ estado: seoCostLedger.status, estimado: seoCostLedger.estimatedUsd, real: seoCostLedger.actualUsd })
        .from(seoCostLedger)
        .where(and(eq(seoCostLedger.workspaceId, workspaceId), inArray(seoCostLedger.status, ["reservado", "confirmado"]), gte(seoCostLedger.createdAt, desde), lt(seoCostLedger.createdAt, hasta)));
      const comprometido = filas.reduce((suma, f) => suma + (f.estado === "confirmado" ? usd(f.real) : usd(f.estimado)), 0);
      return { budgetUsd: ajuste ? usd(ajuste.presupuesto) : SEO_DEFAULT_MONTHLY_BUDGET_USD, committedUsd: redondearUsd(comprometido) };
    },

    /** Hay una reserva abierta o confirmada con esa referencia: la llamada ya pudo cobrarse y no se repite. */
    async hasCommittedReference(referenceId: string): Promise<boolean> {
      const filas = await db
        .select({ id: seoCostLedger.id })
        .from(seoCostLedger)
        .where(and(eq(seoCostLedger.workspaceId, workspaceId), eq(seoCostLedger.referenceId, referenceId), inArray(seoCostLedger.status, ["reservado", "confirmado"])))
        .limit(1);
      return filas.length > 0;
    },

    /**
     * Cierra con el coste real la reserva abierta de una referencia (la auditoría se lanza y se termina en trabajos
     * distintos, así que el permiso en memoria ya no existe). Devuelve false si no hay reserva abierta.
     */
    async settleByReference(referenceId: string, realUsd: number): Promise<boolean> {
      if (!Number.isFinite(realUsd) || realUsd < 0) throw new RangeError("El coste real no es válido.");
      const real = redondearUsd(realUsd);
      const filas = await db
        .update(seoCostLedger)
        .set({ status: "confirmado", actualUsd: real.toFixed(6) })
        .where(and(eq(seoCostLedger.workspaceId, workspaceId), eq(seoCostLedger.referenceId, referenceId), eq(seoCostLedger.status, "reservado")))
        .returning({ id: seoCostLedger.id });
      if (filas.length > 0) log().info({ evento: "seo.presupuesto.confirmado", workspaceId, referenceId, realUsd: real }, "Gasto de SEO confirmado por referencia");
      return filas.length > 0;
    },

    /** Libera la reserva abierta de una referencia cuando se sabe que no hubo cobro. */
    async releaseByReference(referenceId: string): Promise<boolean> {
      const filas = await db
        .update(seoCostLedger)
        .set({ status: "liberado" })
        .where(and(eq(seoCostLedger.workspaceId, workspaceId), eq(seoCostLedger.referenceId, referenceId), eq(seoCostLedger.status, "reservado")))
        .returning({ id: seoCostLedger.id });
      if (filas.length > 0) log().info({ evento: "seo.presupuesto.liberado", workspaceId, referenceId }, "Reserva de gasto de SEO liberada por referencia");
      return filas.length > 0;
    },

    comprobarPermiso(permiso: SpendPermit): void {
      if (!isIssuedSpendPermit(permiso) || permiso.workspaceId !== workspaceId) throw new ReservationNotFoundError();
    },
  };
}
export type SeoBudget = ReturnType<typeof createSeoBudget>;
