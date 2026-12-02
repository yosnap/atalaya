import type { SeoCostKind } from "../../shared/seo";

/**
 * Permiso de gasto: prueba de que el presupuesto del espacio ya reservó el importe de una llamada de pago.
 * Solo se emite con `issueSpendPermit` (lo hace el módulo de presupuesto tras reservar); una copia hecha
 * a mano o un objeto con la misma forma no pasa `isIssuedSpendPermit`.
 */
export interface SpendPermit {
  readonly workspaceId: string;
  readonly kind: SeoCostKind;
  readonly reservationId: string;
  readonly estimatedUsd: number;
}

const emitidos = new WeakSet<object>();

export function issueSpendPermit(datos: SpendPermit): SpendPermit {
  const permiso = Object.freeze({ ...datos });
  emitidos.add(permiso);
  return permiso;
}

export function isIssuedSpendPermit(valor: unknown): valor is SpendPermit {
  return typeof valor === "object" && valor !== null && emitidos.has(valor);
}

/** Una llamada de pago sale sin permiso de gasto válido para el espacio: no se hizo ninguna petición. */
export class SpendPermitRequiredError extends Error {
  constructor(readonly endpointId: string) {
    super(`La llamada ${endpointId} tiene coste y necesita un permiso de gasto del presupuesto.`);
    this.name = "SpendPermitRequiredError";
  }
}
