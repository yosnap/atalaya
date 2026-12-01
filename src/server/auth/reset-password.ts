import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import type { Database } from "../db";
import { account, session, user } from "../db/schema/auth";
import { ensureOwnerWorkspace } from "./owner-workspace";
import { passwordLengthProblem } from "./password-policy";

export class ResetPasswordError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResetPasswordError";
  }
}

/**
 * Cambia la contraseña de un usuario y cierra todas sus sesiones. Es el rescate de acceso:
 * lo usa el comando `auth:reset-password`, nunca una ruta web. La contraseña no se registra.
 * Si el usuario es el del administrador (`adminEmail`), lo marca como verificado. También garantiza que el usuario tenga su espacio de trabajo: sin él podría entrar y no ver nada.
 */
export async function resetPassword(db: Database, entrada: { email: string; password: string; adminEmail?: string }): Promise<{ closedSessions: number }> {
  const email = entrada.email.trim().toLowerCase();
  const problema = passwordLengthProblem(entrada.password);
  if (problema) throw new ResetPasswordError(problema);
  const [usuario] = await db.select({ id: user.id, name: user.name, email: user.email }).from(user).where(eq(user.email, email));
  if (!usuario) throw new ResetPasswordError("No existe ningún usuario con ese correo.");

  const hash = await hashPassword(entrada.password);
  return db.transaction(async (tx) => {
    const actualizadas = await tx
      .update(account)
      .set({ password: hash })
      .where(and(eq(account.userId, usuario.id), eq(account.providerId, "credential")))
      .returning({ id: account.id });
    if (actualizadas.length === 0) {
      const ahora = new Date();
      await tx.insert(account).values({
        id: randomUUID(),
        accountId: usuario.id,
        providerId: "credential",
        userId: usuario.id,
        password: hash,
        createdAt: ahora,
        updatedAt: ahora,
      });
    }
    // Instalaciones creadas antes de que el administrador naciera verificado: el rescate lo deja verificado.
    if (entrada.adminEmail && usuario.email.trim().toLowerCase() === entrada.adminEmail.trim().toLowerCase()) {
      await tx.update(user).set({ emailVerified: true }).where(eq(user.id, usuario.id));
    }
    await ensureOwnerWorkspace(tx as unknown as Database, usuario);
    const cerradas = await tx.delete(session).where(eq(session.userId, usuario.id)).returning({ id: session.id });
    return { closedSessions: cerradas.length };
  });
}
