import { eq } from "drizzle-orm";
import { APIError } from "better-auth/api";
import type { Logger } from "pino";
import type { Database } from "../db";
import { user } from "../db/schema/auth";

/** Proveedor de contraseña: lo crea el comando del servidor y no pasa por este control. */
const CREDENTIAL_PROVIDER = "credential";

export interface GoogleLinkingDeps {
  db: Database;
  logger: Logger;
  /** Correo de `ATALAYA_ADMIN_EMAIL`. */
  adminEmail: string;
}

/**
 * Hook previo a crear una cuenta: un proveedor externo solo puede enlazarse al usuario cuyo correo
 * coincide, sin distinguir mayúsculas, con el del administrador. Better Auth ya exige que el proveedor
 * dé el correo por verificado y que el usuario exista (Google nunca crea usuarios: lo impide
 * `guardRegistration`); aquí se añade la comparación con el administrador, que no depende de opciones
 * de la librería. El rechazo se registra sin correo.
 */
export async function guardAccountLinking(cuenta: { providerId: string; userId: string }, deps: GoogleLinkingDeps): Promise<void> {
  if (cuenta.providerId === CREDENTIAL_PROVIDER) return;
  const admin = deps.adminEmail.trim().toLowerCase();
  const [dueno] = await deps.db.select({ email: user.email }).from(user).where(eq(user.id, cuenta.userId)).limit(1);
  if (admin && dueno && dueno.email.trim().toLowerCase() === admin) return;
  deps.logger.warn({ evento: "auth.enlace-rechazado", causa: "correo-no-administrador", proveedor: cuenta.providerId }, "Enlace de proveedor externo rechazado");
  throw new APIError("FORBIDDEN", { message: "Solo la cuenta del administrador puede enlazarse con un proveedor externo." });
}
