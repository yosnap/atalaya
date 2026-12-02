import type { Logger } from "pino";
import { resendEmailSchema, type ResendEmail } from "../../../shared/resend-schema";
import { getLogger } from "../../logger";
import { ResendError, type ResendClient } from "./client";

/** Remitente por defecto del transporte de Mailpit cuando no hay `RESEND_FROM`. */
export const MAILPIT_DEFAULT_FROM = "Atalaya <atalaya@atalaya.local>";

export interface MailpitClientDeps {
  /** URL base de la interfaz de Mailpit (`MAILPIT_URL`), sin `/api`. */
  baseUrl: string;
  from?: string;
  logger?: Logger;
  /** Se inyecta en las pruebas; por defecto `fetch`. */
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** Separa `Nombre <correo@dominio>` en nombre y correo; sin ángulos, todo es el correo. */
export function parseAddress(valor: string): { Name: string; Email: string } {
  const m = /^\s*(?:"?([^"<]*?)"?\s*)?<([^<>]+)>\s*$/.exec(valor);
  if (!m) return { Name: "", Email: valor.trim() };
  return { Name: (m[1] ?? "").trim(), Email: m[2]!.trim() };
}

/** Cuerpo de `POST /api/v1/send` de Mailpit. Los adjuntos con `ContentID` van en línea (`cid:`). */
export function toMailpitMessage(correo: ResendEmail, from: string) {
  return {
    From: parseAddress(from),
    To: [{ Name: "", Email: correo.to }],
    Subject: correo.subject,
    Text: correo.text,
    ...(correo.html ? { HTML: correo.html } : {}),
    ...(correo.attachments?.length ? { Attachments: correo.attachments.map((a) => ({ Content: a.content, Filename: a.filename, ContentType: a.contentType, ContentID: a.contentId })) } : {}),
    Headers: { "X-Atalaya-Idempotency-Key": correo.idempotencyKey },
  };
}

/**
 * Cliente de correo local contra Mailpit, con la misma interfaz que el de Resend. Solo para desarrollo: la
 * configuración rechaza este transporte en producción. Registra con el mismo logger (y su redacción) y falla con
 * `ResendError` para que la entrega trate los errores igual.
 */
export function createMailpitClient(deps: MailpitClientDeps): ResendClient {
  const logger = deps.logger ?? getLogger();
  const llamar = deps.fetch ?? fetch;
  const from = deps.from ?? MAILPIT_DEFAULT_FROM;
  const url = `${deps.baseUrl.replace(/\/+$/, "")}/api/v1/send`;

  return {
    async send(entrada) {
      const correo = resendEmailSchema.parse(entrada);
      let respuesta: Response;
      try {
        respuesta = await llamar(url, {
          method: "POST",
          headers: { "content-type": "application/json", "user-agent": "atalaya" },
          body: JSON.stringify(toMailpitMessage(correo, from)),
          signal: AbortSignal.timeout(deps.timeoutMs ?? 10_000),
        });
      } catch (error) {
        logger.warn({ evento: "mailpit.envio.red", tipo: error instanceof Error ? error.name : "desconocido" }, "Fallo de red enviando por Mailpit");
        throw new ResendError("no_disponible", "No se pudo contactar con Mailpit. Comprueba que está levantado (docker compose up -d mailpit).", true);
      }
      if (!respuesta.ok) {
        logger.warn({ evento: "mailpit.envio.fallo", estado: respuesta.status }, "Mailpit no aceptó el envío");
        const transitorio = respuesta.status >= 500;
        throw new ResendError(transitorio ? "no_disponible" : "rechazado", transitorio ? "Mailpit no ha respondido bien. Se reintentará más tarde." : "Mailpit ha rechazado el correo. Revisa el remitente y el destinatario.", transitorio);
      }
      let id: unknown;
      try {
        id = ((await respuesta.json()) as { ID?: unknown }).ID;
      } catch {
        id = undefined;
      }
      if (typeof id !== "string" || id.length === 0) throw new ResendError("respuesta_no_valida", "Mailpit aceptó el correo pero no devolvió su identificador.", false);
      logger.info({ evento: "mailpit.envio.ok", id }, "Correo enviado por Mailpit");
      return { id };
    },
  };
}
