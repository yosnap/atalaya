import { ConnectorInactiveError, ModuleDisabledError } from "../connectors/connector";
import { SpendPermitRequiredError } from "../connectors/spend-permit";
import { AuthExpiredError, NotFoundError, QuotaExceededError, TransientError } from "../connectors/source-reader";
import { DataforseoRejectedError } from "../sources/dataforseo/envelope";

/**
 * La llamada salió y DataForSEO la procesó (o pudo procesarla) pero la respuesta no permite saber qué cobró
 * (200 sin identificador, SERP ilegible...). Es un `TransientError`: quien llama mantiene la reserva y reintenta
 * recuperando el resultado en lugar de pagar otra vez.
 */
export class AmbiguousChargeError extends TransientError {}

/**
 * `true` solo si el fallo garantiza que no hubo cobro: la petición ni salió (cerrojos) o el proveedor la rechazó
 * de forma explícita (credenciales, saldo, campos, recurso). Cualquier otro fallo (timeout, corte de red, 5xx,
 * respuesta ilegible) es ambiguo: la petición pudo cobrarse y la reserva no se libera.
 */
export function isSafeRejection(error: unknown): boolean {
  if (error instanceof AmbiguousChargeError) return false;
  return (
    error instanceof DataforseoRejectedError ||
    error instanceof AuthExpiredError ||
    error instanceof QuotaExceededError ||
    error instanceof NotFoundError ||
    error instanceof ModuleDisabledError ||
    error instanceof ConnectorInactiveError ||
    error instanceof SpendPermitRequiredError
  );
}
