import type { Logger } from "pino";
import { resendEmailSchema, type ResendEmail } from "../../../shared/resend-schema";
import { getLogger } from "../../logger";
import { ConnectorInactiveError, type ConnectorRequest, type ConnectorResponse } from "../connector";
import { EndpointNotAllowedError } from "../read-endpoints";

export const RESEND_HOST = "api.resend.com";
export const RESEND_EMAILS_URL = `https://${RESEND_HOST}/emails`;

export type ResendErrorCode = "clave_invalida" | "rechazado" | "limite" | "no_disponible" | "conflicto" | "respuesta_no_valida";

/** Fallo enviando por Resend. El mensaje dice qué hacer y nunca lleva la clave, el correo ni el cuerpo de la respuesta. */
export class ResendError extends Error {
  constructor(
    readonly code: ResendErrorCode,
    mensaje: string,
    /** Si repetir el mismo envío (misma clave de idempotencia) puede funcionar más tarde. */
    readonly transient: boolean,
  ) {
    super(mensaje);
    this.name = "ResendError";
  }
}

/** Escapa el texto de fuera antes de meterlo en HTML. */
export function escapeHtml(texto: string): string {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** HTML mínimo a partir de texto plano: párrafos por línea en blanco, todo escapado. */
export function textToHtml(texto: string): string {
  return texto
    .split(/\n{2,}/)
    .map((parrafo) => `<p>${escapeHtml(parrafo).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function estadoAError(estado: number, cuerpo: string): ResendError {
  if (estado === 401 || estado === 403) return new ResendError("clave_invalida", "Resend no acepta esta clave o el dominio del remitente no está verificado. Revisa la clave y el dominio en Resend.", false);
  if (estado === 429) return new ResendError("limite", "Resend ha limitado los envíos. Se reintentará más tarde.", true);
  if (estado === 409) {
    const concurrente = /concurrent/i.test(cuerpo);
    return new ResendError("conflicto", concurrente ? "Resend está procesando este mismo envío. Se reintentará." : "Resend ya vio esa clave de idempotencia con otro contenido.", concurrente);
  }
  if (estado >= 500) return new ResendError("no_disponible", "Resend no ha respondido bien. Se reintentará más tarde.", true);
  return new ResendError("rechazado", "Resend ha rechazado el correo. Revisa el remitente y el destinatario.", false);
}

export interface ResendClientDeps {
  /** Requester con cerrojo, clave y lista cerrada ya aplicados. */
  request: (peticion: ConnectorRequest) => Promise<ConnectorResponse>;
  from: string;
  logger?: Logger;
  /** Intentos totales ante 429 y 5xx (por defecto 3). */
  maxAttempts?: number;
  /** Espera entre intentos; se inyecta en las pruebas. */
  sleep?: (ms: number) => Promise<void>;
}

export interface ResendClient {
  send(correo: ResendEmail): Promise<{ id: string }>;
}

const esperar = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createResendClient(deps: ResendClientDeps): ResendClient {
  const logger = deps.logger ?? getLogger();
  const intentos = deps.maxAttempts ?? 3;
  const dormir = deps.sleep ?? esperar;

  return {
    async send(entrada) {
      const correo = resendEmailSchema.parse(entrada);
      const cuerpo = JSON.stringify({ from: deps.from, to: [correo.to], subject: correo.subject, text: correo.text, ...(correo.html ? { html: correo.html } : {}), ...(correo.attachments?.length ? { attachments: correo.attachments.map((a) => ({ filename: a.filename, content: a.content, content_type: a.contentType, content_id: a.contentId })) } : {}) });
      let ultimo: ResendError | undefined;
      for (let intento = 1; intento <= intentos; intento++) {
        let respuesta: ConnectorResponse;
        try {
          respuesta = await deps.request({
            url: RESEND_EMAILS_URL,
            method: "POST",
            headers: { "content-type": "application/json", "idempotency-key": correo.idempotencyKey, "user-agent": "atalaya" },
            body: cuerpo,
          });
        } catch (error) {
          if (error instanceof ConnectorInactiveError || error instanceof EndpointNotAllowedError) throw error;
          ultimo = new ResendError("no_disponible", "No se pudo contactar con Resend. Se reintentará más tarde.", true);
          logger.warn({ evento: "resend.envio.red", intento, tipo: error instanceof Error ? error.name : "desconocido" }, "Fallo de red enviando por Resend");
          if (intento < intentos) await dormir(500 * 2 ** (intento - 1));
          continue;
        }
        if (respuesta.status >= 200 && respuesta.status < 300) {
          let id: unknown;
          try {
            id = (JSON.parse(respuesta.body) as { id?: unknown }).id;
          } catch {
            id = undefined;
          }
          // Resend aceptó el envío: sin identificador no se puede dar por entregado ni reintentar sin riesgo de duplicado.
          if (typeof id !== "string" || id.length === 0) throw new ResendError("respuesta_no_valida", "Resend aceptó el correo pero no devolvió su identificador.", false);
          return { id };
        }
        ultimo = estadoAError(respuesta.status, respuesta.body);
        logger.warn({ evento: "resend.envio.fallo", intento, estado: respuesta.status, codigo: ultimo.code }, "Resend no aceptó el envío");
        if (!ultimo.transient) throw ultimo;
        if (intento < intentos) {
          const segundos = Number(respuesta.headers["retry-after"]);
          await dormir(Number.isFinite(segundos) && segundos > 0 ? Math.min(segundos, 30) * 1000 : 500 * 2 ** (intento - 1));
        }
      }
      throw ultimo ?? new ResendError("no_disponible", "Resend no ha respondido.", true);
    },
  };
}
