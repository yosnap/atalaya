import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import type { Logger } from "pino";
import type { Database } from "../db";
import { findPgError } from "../db/errors";
import { getLogger } from "../logger";
import { account, collaboratorInvitation, member, siteCollaborator, user } from "../db/schema/auth";
import { hashToken } from "../reports/secrets";
import type { CollaboratorPermission } from "../../shared/collaborators";
import { INVITATION_TTL_DAYS } from "../../shared/collaborators";
import { passwordLengthProblem } from "../auth/password-policy";

/** El enlace no es válido, ya se usó o ha caducado. El mensaje es el mismo en los tres casos: sin oráculo. */
export class InvitacionInvalidaError extends Error {
  constructor() {
    super("El enlace de invitación no es válido.");
    this.name = "InvitacionInvalidaError";
  }
}

/** El correo ya tiene cuenta y la contraseña escrita no coincide. No se dice cuál de las dos falló. */
export class CredencialesInvalidasError extends Error {
  constructor() {
    super("Revisa el correo o la contraseña.");
    this.name = "CredencialesInvalidasError";
  }
}

/** La contraseña no cumple la política; el mensaje dice cuántos caracteres hacen falta. */
export class ContrasenaInvalidaError extends Error {
  constructor(readonly problema: string) {
    super(problema);
    this.name = "ContrasenaInvalidaError";
  }
}

export interface InvitationDeps {
  db: Database;
  /** Reloj inyectable para simular el paso del tiempo en las pruebas. */
  now?: () => Date;
  logger?: Logger;
}

/** Token de invitación: 32 bytes aleatorios en base64url (256 bits). Solo se guarda su SHA-256. */
export function nuevoTokenInvitacion(): string {
  return randomBytes(32).toString("base64url");
}

/** Hash del token: en la base y en los contadores de límites solo entra esto, nunca el token. */
export const hashDeToken = (token: string): string => hashToken(token);

export interface CrearInvitacionInput {
  workspaceId: string;
  siteId: string;
  /** Correo ya normalizado (minúsculas, sin espacios). */
  email: string;
  permisos: CollaboratorPermission[];
  invitedBy: string;
}

/**
 * Crea una invitación: anula las pendientes del mismo correo y web (un solo enlace vivo por persona y web) e
 * inserta una nueva con su token. El token en claro solo vuelve aquí, para el correo; en la base queda su hash.
 */
export async function crearInvitacion(deps: InvitationDeps, entrada: CrearInvitacionInput): Promise<{ id: string; token: string; expiresAt: Date }> {
  const ahora = (deps.now ?? (() => new Date()))();
  const token = nuevoTokenInvitacion();
  const expiresAt = new Date(ahora.getTime() + INVITATION_TTL_DAYS * 86_400_000);
  const id = await deps.db.transaction(async (tx) => {
    await tx
      .update(collaboratorInvitation)
      .set({ revokedAt: ahora })
      .where(
        and(
          eq(collaboratorInvitation.workspaceId, entrada.workspaceId),
          eq(collaboratorInvitation.siteId, entrada.siteId),
          eq(collaboratorInvitation.email, entrada.email),
          isNull(collaboratorInvitation.acceptedAt),
          isNull(collaboratorInvitation.revokedAt),
        ),
      );
    const [nueva] = await tx
      .insert(collaboratorInvitation)
      .values({
        workspaceId: entrada.workspaceId,
        siteId: entrada.siteId,
        email: entrada.email,
        permissions: entrada.permisos,
        tokenHash: hashDeToken(token),
        expiresAt,
        invitedBy: entrada.invitedBy,
      })
      .returning({ id: collaboratorInvitation.id });
    return nueva!.id;
  });
  return { id, token, expiresAt };
}

/** La invitación viva (sin usar, sin revocar y sin caducar) de un token, o `undefined`. */
export async function resolverInvitacion(db: Database, token: string, ahora: Date) {
  const [invitacion] = await db
    .select()
    .from(collaboratorInvitation)
    .where(
      and(
        eq(collaboratorInvitation.tokenHash, hashDeToken(token)),
        isNull(collaboratorInvitation.acceptedAt),
        isNull(collaboratorInvitation.revokedAt),
        gt(collaboratorInvitation.expiresAt, ahora),
      ),
    )
    .limit(1);
  return invitacion;
}

export interface AceptarInvitacionInput {
  token: string;
  nombre: string;
  password: string;
}

export interface AceptarResultado {
  userId: string;
  workspaceId: string;
  siteId: string;
}

const esCorreoDuplicado = (error: unknown): boolean => {
  const pg = findPgError(error);
  return pg?.code === "23505" && pg.constraint === "user_email_unique";
};

/**
 * Acepta una invitación: consume el token (un solo uso, atómico), crea la cuenta con contraseña si el correo no
 * tiene (misma política que el resto de la aplicación), enlaza la persona al espacio como `colaborador` y concede
 * los permisos de la invitación en la web. Si el correo ya tiene cuenta, la contraseña escrita debe coincidir:
 * aquí no se cambian contraseñas, y la respuesta no revela si el correo existe.
 */
export async function aceptarInvitacion(deps: InvitationDeps, entrada: AceptarInvitacionInput): Promise<AceptarResultado> {
  const ahora = (deps.now ?? (() => new Date()))();
  const log = deps.logger ?? getLogger();

  // La política se comprueba antes que nada: la misma respuesta con o sin correo registrado, sin oráculo.
  const problema = passwordLengthProblem(entrada.password);
  if (problema) throw new ContrasenaInvalidaError(problema);

  const invitacion = await resolverInvitacion(deps.db, entrada.token, ahora);
  if (!invitacion) throw new InvitacionInvalidaError();

  const [existente] = await deps.db.select({ id: user.id }).from(user).where(eq(user.email, invitacion.email));
  if (existente) {
    const cuentas = await deps.db
      .select({ password: account.password })
      .from(account)
      .where(and(eq(account.userId, existente.id), eq(account.providerId, "credential")));
    const hash = cuentas[0]?.password;
    const coincide = typeof hash === "string" && (await verifyPassword({ hash, password: entrada.password }).catch(() => false));
    if (!coincide) {
      log.warn({ evento: "invitacion.aceptar.credenciales", invitacion: invitacion.id }, "Aceptación rechazada: la contraseña no coincide con la cuenta existente");
      throw new CredencialesInvalidasError();
    }
  }

  // El hash se hace fuera de la transacción (es caro) y solo si hace falta crear la cuenta.
  const hashNueva = existente ? null : await hashPassword(entrada.password);

  return deps.db.transaction(async (tx) => {
    // Consumo atómico del token: con dos accepted simultáneos, solo una transacción lo consigue.
    const [consumida] = await tx
      .update(collaboratorInvitation)
      .set({ acceptedAt: ahora })
      .where(
        and(
          eq(collaboratorInvitation.id, invitacion.id),
          isNull(collaboratorInvitation.acceptedAt),
          isNull(collaboratorInvitation.revokedAt),
          gt(collaboratorInvitation.expiresAt, ahora),
        ),
      )
      .returning({ id: collaboratorInvitation.id });
    if (!consumida) throw new InvitacionInvalidaError();

    let userId = existente?.id;
    if (!userId) {
      userId = randomUUID();
      try {
        // Anidada para que un correo duplicado rebobile solo este punto de guardado y la transacción siga viva.
        await tx.transaction(async (txAlta) => {
          await txAlta.insert(user).values({ id: userId!, name: entrada.nombre, email: invitacion.email, emailVerified: true, createdAt: ahora, updatedAt: ahora });
          await txAlta.insert(account).values({
            id: randomUUID(),
            accountId: userId!,
            providerId: "credential",
            userId: userId!,
            password: hashNueva!,
            createdAt: ahora,
            updatedAt: ahora,
          });
        });
      } catch (error) {
        if (!esCorreoDuplicado(error)) throw error;
        // Otra invitación con el mismo correo se aceptó antes: se adopta esa cuenta (la contraseña ya se ha verificado contra ella).
        const [otra] = await tx.select({ id: user.id }).from(user).where(eq(user.email, invitacion.email));
        if (!otra) throw error;
        userId = otra.id;
      }
    }

    // Una fila de miembro por persona y espacio: si ya es miembro (o gestora), se conserva su fila y su rol.
    await tx
      .insert(member)
      .values({ id: randomUUID(), organizationId: invitacion.workspaceId, userId, role: "colaborador", createdAt: ahora })
      .onConflictDoNothing({ target: [member.organizationId, member.userId] });

    // El acceso vivo es `site_collaborator`: revocar y volver a aceptar reactiva la misma fila con los permisos nuevos.
    await tx
      .insert(siteCollaborator)
      .values({
        workspaceId: invitacion.workspaceId,
        siteId: invitacion.siteId,
        userId,
        permissions: invitacion.permissions,
        state: "activo",
        invitedBy: invitacion.invitedBy,
        createdAt: ahora,
      })
      .onConflictDoUpdate({
        target: [siteCollaborator.siteId, siteCollaborator.userId],
        set: { permissions: invitacion.permissions, state: "activo", revokedAt: null, invitedBy: invitacion.invitedBy },
      });

    log.info({ evento: "invitacion.aceptada", invitacion: invitacion.id, workspaceId: invitacion.workspaceId, siteId: invitacion.siteId }, "Invitación aceptada");
    return { userId, workspaceId: invitacion.workspaceId, siteId: invitacion.siteId };
  });
}