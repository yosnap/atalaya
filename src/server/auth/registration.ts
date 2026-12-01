import { APIError } from "better-auth/api";
import type { Logger } from "pino";

export type RejectionReason = "alta-web-cerrada" | "alta-google-cerrada";

const MESSAGES: Record<RejectionReason, string> = {
  "alta-web-cerrada": "El alta por la web está cerrada. El primer usuario se crea en el servidor con el comando auth:create-admin.",
  "alta-google-cerrada": "Este correo no tiene cuenta en Atalaya y el alta por la web está cerrada: Google solo permite entrar a quien ya existe.",
};

/** Rutas de Better Auth por las que se entra con un proveedor externo. */
export function isSocialPath(path: string | undefined | null): boolean {
  if (!path) return false;
  return path.startsWith("/callback") || path.startsWith("/sign-in/social") || path.startsWith("/oauth2");
}

/** Motivo del rechazo según cómo llega el alta; no depende de los usuarios que haya ni del correo. */
export function rejectionReason(path: string | undefined | null): RejectionReason {
  return isSocialPath(path) ? "alta-google-cerrada" : "alta-web-cerrada";
}

export interface RegistrationGuardDeps {
  logger: Logger;
}

/**
 * Hook previo a crear un usuario: por HTTP nunca se crea ninguno, ni con correo y contraseña ni con
 * Google, haya o no usuarios y sea cual sea el correo. El alta por contraseña no verifica el correo
 * y el del administrador es adivinable, así que el primer usuario se crea solo con el comando
 * `auth:create-admin`, que escribe en la base sin pasar por aquí. El log no lleva el correo.
 */
export function guardRegistration(path: string | undefined | null, deps: RegistrationGuardDeps): never {
  const reason = rejectionReason(path);
  deps.logger.warn({ evento: "registro.rechazo", causa: reason, ruta: path ?? null }, "Alta por la web rechazada");
  throw new APIError("FORBIDDEN", { message: MESSAGES[reason] });
}
