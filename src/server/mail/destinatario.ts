import type { Logger } from "pino";
import { getEnv } from "../env";

/**
 * Destinatario real de un correo saliente. En desarrollo, `MAIL_TO_OVERRIDE` desvía **todo** el correo a una única
 * dirección propia: así se prueba el envío con Resend sin dominio verificado (que solo admite la dirección de la
 * cuenta) y no se manda un informe a un cliente real desde una máquina de desarrollo.
 *
 * En producción la variable no se admite (lo rechaza la configuración al arrancar), así que aquí siempre es el
 * contacto del cliente.
 */
export function destinatarioDeCorreo(correo: string, logger?: Logger, contexto: Record<string, unknown> = {}): string {
  const desvio = getEnv().MAIL_TO_OVERRIDE;
  if (!desvio) return correo;
  logger?.warn({ evento: "correo.desviado", destinoOriginal: correo, desvio, ...contexto }, "Correo desviado por MAIL_TO_OVERRIDE (solo desarrollo)");
  return desvio;
}
