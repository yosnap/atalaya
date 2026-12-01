import { eq } from "drizzle-orm";
import { APIError } from "better-auth/api";
import type { Logger } from "pino";
import type { Database } from "../db";
import { z } from "zod";
import { user } from "../db/schema/auth";

/** Proveedor de contraseña: lo crea el comando del servidor y no pasa por este control. */
const CREDENTIAL_PROVIDER = "credential";

export interface GoogleLinkingDeps {
  db: Database;
  logger: Logger;
  /** Correo de `ATALAYA_ADMIN_EMAIL`. */
  adminEmail: string;
  /** Ruta de la petición que provoca el enlace, si se conoce. */
  path?: string;
}

const FORBIDDEN_MESSAGE = "Solo la cuenta del administrador puede enlazarse con un proveedor externo.";

function reject(logger: Logger, causa: string, contexto: Record<string, unknown>): never {
  logger.warn({ evento: "auth.enlace-rechazado", causa, ...contexto }, "Enlace de proveedor externo rechazado");
  throw new APIError("FORBIDDEN", { message: FORBIDDEN_MESSAGE });
}

/** El correo no admite espacios en los extremos: la librería busca al usuario sin recortarlos. */
const googleProfileSchema = z.object({
  email: z
    .string()
    .refine((correo) => correo === correo.trim())
    .optional(),
  email_verified: z.unknown().optional(),
});

/**
 * Control propio sobre el perfil que devuelve Google, antes de crear o enlazar nada: exige
 * `email_verified === true` y que el correo del perfil sea el del administrador (sin distinguir
 * mayúsculas). Falla en cerrado: perfil con otra forma o `adminEmail` vacío también se rechazan.
 * El rechazo se registra con una causa distinta por motivo y sin correo.
 */
export function assertGoogleProfile(perfil: unknown, deps: { logger: Logger; adminEmail: string }): void {
  const admin = deps.adminEmail.trim().toLowerCase();
  if (!admin) reject(deps.logger, "administrador-sin-configurar", { proveedor: "google" });
  const crudo = googleProfileSchema.safeParse(perfil);
  if (!crudo.success || !crudo.data.email) reject(deps.logger, "perfil-invalido", { proveedor: "google" });
  if (crudo.data.email_verified !== true) reject(deps.logger, "correo-no-verificado", { proveedor: "google" });
  if (crudo.data.email.toLowerCase() !== admin) reject(deps.logger, "correo-no-administrador", { proveedor: "google", origen: "perfil" });
}

/**
 * Segunda barrera, previa a crear una cuenta: un proveedor externo solo puede enlazarse al usuario
 * cuyo correo local coincide, sin distinguir mayúsculas, con el del administrador. No ve el perfil
 * del proveedor (de eso se ocupa `assertGoogleProfile`). El rechazo se registra sin correo, con el
 * `userId` y la ruta cuando se conocen.
 */
export async function guardAccountLinking(cuenta: { providerId: string; userId: string }, deps: GoogleLinkingDeps): Promise<void> {
  if (cuenta.providerId === CREDENTIAL_PROVIDER) return;
  const admin = deps.adminEmail.trim().toLowerCase();
  const [dueno] = await deps.db.select({ email: user.email }).from(user).where(eq(user.id, cuenta.userId)).limit(1);
  if (admin && dueno && dueno.email.trim().toLowerCase() === admin) return;
  reject(deps.logger, admin ? "correo-no-administrador" : "administrador-sin-configurar", {
    proveedor: cuenta.providerId,
    userId: cuenta.userId,
    ruta: deps.path,
  });
}
