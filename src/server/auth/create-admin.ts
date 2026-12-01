import { randomUUID } from "node:crypto";
import { count, sql } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { REGISTRATION_STATE_ID, type Database } from "../db";
import { registrationState } from "../db/schema/access";
import { account, user } from "../db/schema/auth";
import { ensureOwnerWorkspace } from "./owner-workspace";
import { passwordLengthProblem } from "./password-policy";

export class CreateAdminError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CreateAdminError";
  }
}

export interface CreateAdminInput {
  /** Correo de `ATALAYA_ADMIN_EMAIL`: el comando no acepta ningún otro. */
  adminEmail: string;
  password: string;
}

const NOMBRE_ADMINISTRADOR = "Administrador";

/**
 * Crea el primer usuario: el del correo de `ATALAYA_ADMIN_EMAIL`, con su cuenta de contraseña y su
 * espacio de trabajo propietario. Es la única vía de alta (la web está cerrada siempre), así que
 * solo lo usa el comando `auth:create-admin`. Un bloqueo consultivo serializa las ejecuciones
 * simultáneas: la segunda ve el usuario ya creado y falla sin cambiar nada. La contraseña no se registra.
 */
export async function createAdmin(db: Database, entrada: CreateAdminInput): Promise<{ userId: string; workspaceId: string }> {
  const email = entrada.adminEmail.trim().toLowerCase();
  if (!email) throw new CreateAdminError("Falta ATALAYA_ADMIN_EMAIL: define el correo del administrador antes de crearlo.");
  const problema = passwordLengthProblem(entrada.password);
  if (problema) throw new CreateAdminError(problema);

  const hash = await hashPassword(entrada.password);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('atalaya.registro'))`);
    const [{ total } = { total: 0 }] = await tx.select({ total: count() }).from(user);
    if (total > 0) {
      throw new CreateAdminError("Ya existe un usuario: este comando solo crea el primero. Para recuperar el acceso usa auth:reset-password.");
    }

    const userId = randomUUID();
    const ahora = new Date();
    await tx.insert(user).values({ id: userId, name: NOMBRE_ADMINISTRADOR, email, emailVerified: false, createdAt: ahora, updatedAt: ahora });
    await tx.insert(account).values({
      id: randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: hash,
      createdAt: ahora,
      updatedAt: ahora,
    });
    const workspaceId = await ensureOwnerWorkspace(tx as unknown as Database, { id: userId, name: NOMBRE_ADMINISTRADOR });
    await tx.insert(registrationState).values({ id: REGISTRATION_STATE_ID, firstEmail: email }).onConflictDoNothing();
    if (!workspaceId) throw new CreateAdminError("No se pudo crear el espacio de trabajo del administrador; no se ha guardado nada.");
    return { userId, workspaceId };
  });
}
