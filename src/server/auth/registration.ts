import { sql } from "drizzle-orm";
import { APIError } from "better-auth/api";
import type { Logger } from "pino";
import { REGISTRATION_STATE_ID } from "../db";
import { registrationState } from "../db/schema/access";
import { currentTransaction } from "./transaction-context";

export type RejectionReason = "registro-cerrado" | "correo-no-autorizado" | "correo-sin-verificar" | "contexto-desconocido";

export type RegistrationDecision = { allow: true } | { allow: false; reason: RejectionReason; message: string };

export interface RegistrationInput {
  /** Ya existe la fila de cierre del registro. */
  closed: boolean;
  adminEmail: string;
  email: string;
  emailVerified: boolean;
  /** El alta llega por un proveedor externo (Google) y no por correo y contraseña. */
  viaSocial: boolean;
}

const MESSAGES: Record<RejectionReason, string> = {
  "registro-cerrado": "El registro está cerrado: este espacio ya tiene su primer usuario.",
  "correo-no-autorizado": "Este correo no está autorizado para crear la primera cuenta.",
  "correo-sin-verificar": "Google no ha verificado este correo, así que no se puede crear la cuenta con él.",
  "contexto-desconocido": "No se ha podido determinar cómo se solicita el alta, así que se rechaza por seguridad.",
};

/** Decisión pura de alta: sin acceso a la base de datos, para probarla de forma exhaustiva. */
export function evaluateRegistration(input: RegistrationInput): RegistrationDecision {
  const rechazo = (reason: RejectionReason): RegistrationDecision => ({ allow: false, reason, message: MESSAGES[reason] });
  if (input.closed) return rechazo("registro-cerrado");
  if (input.email.trim().toLowerCase() !== input.adminEmail.trim().toLowerCase()) return rechazo("correo-no-autorizado");
  if (input.viaSocial && !input.emailVerified) return rechazo("correo-sin-verificar");
  return { allow: true };
}

/** Rutas de Better Auth por las que se entra con un proveedor externo. */
export function isSocialPath(path: string | undefined | null): boolean {
  if (!path) return false;
  return path.startsWith("/callback") || path.startsWith("/sign-in/social") || path.startsWith("/oauth2");
}

export interface RegistrationGuardDeps {
  adminEmail: string;
  logger: Logger;
}

interface NewUser {
  email: string;
  emailVerified?: boolean | null;
}

/**
 * Hook previo a crear un usuario. Corre dentro de la transacción del alta: toma un bloqueo
 * consultivo que serializa los altas simultáneas, comprueba la fila de cierre, aplica la
 * decisión y, si procede, escribe esa fila. Los demás altas esperan, ven la fila y se rechazan.
 */
export async function guardRegistration(
  usuario: NewUser,
  path: string | undefined | null,
  deps: RegistrationGuardDeps,
): Promise<void> {
  const tx = currentTransaction();
  const viaSocial = isSocialPath(path);
  const rechazar = (reason: RejectionReason, message: string): never => {
    deps.logger.warn(
      { evento: "registro.rechazo", causa: reason, ruta: path ?? null, viaSocial },
      "Alta rechazada",
    );
    throw new APIError("FORBIDDEN", { message });
  };

  if (!tx) {
    deps.logger.error({ evento: "registro.sin-transaccion", ruta: path ?? null }, "El alta se ha lanzado fuera de una transacción");
    return rechazar("contexto-desconocido", MESSAGES["contexto-desconocido"]);
  }

  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('atalaya.registro'))`);
  const [fila] = await tx.select({ id: registrationState.id }).from(registrationState);
  const decision = evaluateRegistration({
    closed: Boolean(fila),
    adminEmail: deps.adminEmail,
    email: usuario.email,
    emailVerified: usuario.emailVerified === true,
    viaSocial,
  });
  if (!decision.allow) return rechazar(decision.reason, decision.message);

  await tx.insert(registrationState).values({ id: REGISTRATION_STATE_ID, firstEmail: usuario.email.trim().toLowerCase() });
  deps.logger.info({ evento: "registro.primer-usuario", viaSocial }, "Registro cerrado tras el primer alta");
}
