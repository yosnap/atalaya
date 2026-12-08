import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { getAuthDatabase } from "../db";
import { SiteNotFoundError } from "../db/errors";
import { getEnv } from "../env";
import { getLogger } from "../logger";
import { collaboratorInvitation, siteCollaborator, user } from "../db/schema/auth";
import { site } from "../db/schema/core";
import { destinatarioDeCorreo } from "../mail/destinatario";
import { buildInvitationEmail } from "../mail/invitation-template";
import { getResendClient } from "../connectors/resend/account";
import { getInvitationRuntime } from "../invitations/runtime";
import { aceptarInvitacion as aceptarNucleo, crearInvitacion, hashDeToken, resolverInvitacion } from "../invitations/invitations";
import { InvitacionInvalidaError } from "../invitations/invitations";
import { transportConfigFromEnv } from "../http/config";
import { INVITATION_ACCEPT_IP_LIMITS, INVITATION_ACCEPT_LINK_LIMITS, INVITATION_VIEW_IP_LIMITS } from "../http/rate-limiter";
import { resolveRequestContext } from "../http/request-context";
import { esGestorDeEspacio } from "../../shared/roles";
import type { CollaboratorPermission } from "../../shared/collaborators";
import { INVITATION_TTL_DAYS } from "../../shared/collaborators";
import { acceptanceInputSchema, invitationInputSchema } from "../../shared/invitation-schema";
import type { ColaboradoresUi, InvitacionPublicaUi } from "../../shared/ui-contract";
import { runUi } from "./run-ui";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { ColaboradoresPermissionError, ColaboradorYaActivoError, CorreoNoEnviadoError, InvitacionNoEncontradaError, LimitePeticionesError } from "./ui-errors";

/** IP del cliente de la petición actual, con la política de proxies de confianza de siempre. */
function ipDeLaPeticion(): string {
  return resolveRequestContext(getRequest(), transportConfigFromEnv()).ip;
}

const soloGestores = async (siteId: string) => {
  const sesion = await requireSesionConAlcance();
  if (!esGestorDeEspacio(sesion.role)) throw new ColaboradoresPermissionError();
  const web = await exigirWeb(sesion, siteId);
  return { sesion, web };
};

const aIso = (fecha: Date | null): string | null => (fecha ? fecha.toISOString() : null);

/** Colaboradores e invitaciones pendientes de una web. Solo gestores. */
export const listColaboradores = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => z.object({ siteId: z.uuid() }).parse(entrada))
  .handler(({ data }) =>
    runUi<ColaboradoresUi>("colaboradores.listar", { siteId: data.siteId }, async () => {
      const { sesion } = await soloGestores(data.siteId);
      const db = getAuthDatabase();
      const [filas, pendientes] = await Promise.all([
        db
          .select({
            id: siteCollaborator.id,
            userId: user.id,
            nombre: user.name,
            email: user.email,
            permisos: siteCollaborator.permissions,
            state: siteCollaborator.state,
            createdAt: siteCollaborator.createdAt,
            revokedAt: siteCollaborator.revokedAt,
          })
          .from(siteCollaborator)
          .innerJoin(user, eq(user.id, siteCollaborator.userId))
          .where(and(eq(siteCollaborator.workspaceId, sesion.workspaceId), eq(siteCollaborator.siteId, data.siteId)))
          .orderBy(desc(siteCollaborator.createdAt)),
        db
          .select()
          .from(collaboratorInvitation)
          .where(
            and(
              eq(collaboratorInvitation.workspaceId, sesion.workspaceId),
              eq(collaboratorInvitation.siteId, data.siteId),
              isNull(collaboratorInvitation.acceptedAt),
              isNull(collaboratorInvitation.revokedAt),
              gt(collaboratorInvitation.expiresAt, new Date()),
            ),
          )
          .orderBy(desc(collaboratorInvitation.createdAt)),
      ]);
      return {
        colaboradores: filas.map((fila) => ({
          id: fila.id,
          userId: fila.userId,
          nombre: fila.nombre,
          email: fila.email,
          permisos: fila.permisos as CollaboratorPermission[],
          state: fila.state as "activo" | "revocado",
          invitedAt: aIso(fila.createdAt),
          revokedAt: aIso(fila.revokedAt),
        })),
        pendientes: pendientes.map((fila) => ({
          id: fila.id,
          email: fila.email,
          permisos: fila.permissions as CollaboratorPermission[],
          createdAt: fila.createdAt.toISOString(),
          expiresAt: fila.expiresAt.toISOString(),
        })),
      };
    }),
  );

/** ¿Ya es colaboradora activa de esta web con ese correo? */
async function colaboradoraActiva(db: ReturnType<typeof getAuthDatabase>, workspaceId: string, siteId: string, email: string): Promise<boolean> {
  const filas = await db
    .select({ id: siteCollaborator.id })
    .from(siteCollaborator)
    .innerJoin(user, eq(user.id, siteCollaborator.userId))
    .where(and(eq(siteCollaborator.workspaceId, workspaceId), eq(siteCollaborator.siteId, siteId), eq(user.email, email), eq(siteCollaborator.state, "activo")))
    .limit(1);
  return filas.length > 0;
}

/** Invita a un correo a colaborar en la web y le manda el enlace por correo. El token solo viaja en el correo. */
async function invitarYEnviar(sesion: Awaited<ReturnType<typeof requireSesionConAlcance>>, web: { id: string; name: string }, email: string, permisos: CollaboratorPermission[]): Promise<{ id: string; expiresAt: string }> {
  const db = getAuthDatabase();
  if (await colaboradoraActiva(db, sesion.workspaceId, web.id, email)) throw new ColaboradorYaActivoError();

  const { db: dbRuntime, resend } = getInvitationRuntime();
  const ahora = new Date();
  const invitacion = await crearInvitacion({ db: dbRuntime, now: () => ahora }, { workspaceId: sesion.workspaceId, siteId: web.id, email, permisos, invitedBy: sesion.userId });
  try {
    const publicOrigin = new URL(getEnv().BETTER_AUTH_URL).origin;
    const correo = buildInvitationEmail({ web: web.name, enlace: `${publicOrigin}/invitacion/${invitacion.token}`, dias: INVITATION_TTL_DAYS, permisos });
    const cliente = await getResendClient(resend, sesion.workspaceId);
    await cliente.send({
      to: destinatarioDeCorreo(email, getLogger(), { invitacion: invitacion.id }),
      ...correo,
      idempotencyKey: `invitacion-${invitacion.id}`,
    });
  } catch (error) {
    // Si el envío falla la invitación no se da por buena: se anula y se puede reintentar.
    getLogger().warn(
      { evento: "invitacion.correo.fallo", invitacion: invitacion.id, workspaceId: sesion.workspaceId, siteId: web.id, tipo: error instanceof Error ? error.name : "desconocido" },
      "No se pudo enviar el correo de invitación",
    );
    await db.update(collaboratorInvitation).set({ revokedAt: new Date() }).where(eq(collaboratorInvitation.id, invitacion.id));
    throw new CorreoNoEnviadoError();
  }
  getLogger().info({ evento: "invitacion.creada", invitacion: invitacion.id, workspaceId: sesion.workspaceId, siteId: web.id }, "Invitación enviada");
  return { id: invitacion.id, expiresAt: invitacion.expiresAt.toISOString() };
}

/** Envía (o reenvía) una invitación pendiente: anula la anterior y manda una nueva. Solo gestores. */
const entradaWeb = z.object({ siteId: z.uuid() });

export const invitarColaborador = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => invitationInputSchema.extend(entradaWeb.shape).parse(entrada))
  .handler(({ data }) =>
    runUi<{ id: string; expiresAt: string }>("colaboradores.invitar", { siteId: data.siteId }, async () => {
      const { sesion, web } = await soloGestores(data.siteId);
      return invitarYEnviar(sesion, web, data.email, data.permisos);
    }),
  );

export const reenviarInvitacion = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => z.object({ siteId: z.uuid(), invitacionId: z.uuid() }).parse(entrada))
  .handler(({ data }) =>
    runUi<{ id: string; expiresAt: string }>("colaboradores.reenviar", { siteId: data.siteId, invitacion: data.invitacionId }, async () => {
      const { sesion, web } = await soloGestores(data.siteId);
      const db = getAuthDatabase();
      const [pendiente] = await db
        .select()
        .from(collaboratorInvitation)
        .where(
          and(
            eq(collaboratorInvitation.id, data.invitacionId),
            eq(collaboratorInvitation.workspaceId, sesion.workspaceId),
            eq(collaboratorInvitation.siteId, data.siteId),
            isNull(collaboratorInvitation.acceptedAt),
            isNull(collaboratorInvitation.revokedAt),
            gt(collaboratorInvitation.expiresAt, new Date()),
          ),
        )
        .limit(1);
      if (!pendiente) throw new InvitacionNoEncontradaError();
      return invitarYEnviar(sesion, web, pendiente.email, pendiente.permissions as CollaboratorPermission[]);
    }),
  );

/** Revoca el acceso de un colaborador: pierde la web en la petición siguiente, sin cerrar su sesión. Solo gestores. */
export const revocarColaborador = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => z.object({ siteId: z.uuid(), colaboradorId: z.uuid() }).parse(entrada))
  .handler(({ data }) =>
    runUi<{ id: string }>("colaboradores.revocar", { siteId: data.siteId, colaborador: data.colaboradorId }, async () => {
      const { sesion } = await soloGestores(data.siteId);
      const db = getAuthDatabase();
      const [revocado] = await db
        .update(siteCollaborator)
        .set({ state: "revocado", revokedAt: new Date() })
        .where(and(eq(siteCollaborator.id, data.colaboradorId), eq(siteCollaborator.workspaceId, sesion.workspaceId), eq(siteCollaborator.siteId, data.siteId), eq(siteCollaborator.state, "activo")))
        .returning({ id: siteCollaborator.id });
      if (!revocado) throw new SiteNotFoundError();
      getLogger().info({ evento: "colaborador.revocado", colaborador: data.colaboradorId, workspaceId: sesion.workspaceId, siteId: data.siteId, por: sesion.userId }, "Acceso de colaborador revocado");
      return { id: revocado.id };
    }),
  );

/** Anula una invitación pendiente. Solo gestores. */
export const revocarInvitacion = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => z.object({ siteId: z.uuid(), invitacionId: z.uuid() }).parse(entrada))
  .handler(({ data }) =>
    runUi<{ id: string }>("colaboradores.revocar-invitacion", { siteId: data.siteId, invitacion: data.invitacionId }, async () => {
      const { sesion } = await soloGestores(data.siteId);
      const db = getAuthDatabase();
      const [anulada] = await db
        .update(collaboratorInvitation)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(collaboratorInvitation.id, data.invitacionId),
            eq(collaboratorInvitation.workspaceId, sesion.workspaceId),
            eq(collaboratorInvitation.siteId, data.siteId),
            isNull(collaboratorInvitation.acceptedAt),
            isNull(collaboratorInvitation.revokedAt),
          ),
        )
        .returning({ id: collaboratorInvitation.id });
      if (!anulada) throw new InvitacionNoEncontradaError();
      return { id: anulada.id };
    }),
  );

/**
 * Datos mínimos de una invitación para su página pública (sin sesión): la web, el correo invitado y los permisos.
 * Invalida, caducada o usada responden exactamente lo mismo: no se revela nada más.
 */
export const getInvitacion = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => z.object({ token: z.string().trim().min(1).max(128) }).parse(entrada))
  .handler(({ data }) =>
    runUi<InvitacionPublicaUi>("invitacion.ver", {}, async () => {
      const { db, limiter } = getInvitationRuntime();
      const decision = await limiter.consume(`invitacion-ver-ip:${ipDeLaPeticion()}`, INVITATION_VIEW_IP_LIMITS);
      if (!decision.ok) throw new LimitePeticionesError(decision.retryAfterSeconds);
      const invitacion = await resolverInvitacion(db, data.token, new Date());
      if (!invitacion) throw new InvitacionInvalidaError();
      const [web] = await db.select({ name: site.name }).from(site).where(and(eq(site.id, invitacion.siteId), eq(site.workspaceId, invitacion.workspaceId)));
      if (!web) throw new InvitacionInvalidaError();
      return {
        web: web.name,
        email: invitacion.email,
        permisos: invitacion.permissions as CollaboratorPermission[],
        expiresAt: invitacion.expiresAt.toISOString(),
      };
    }),
  );

/**
 * Acepta la invitación desde la página pública: consume el token, crea la cuenta si el correo no tiene y enlaza
 * la web con los permisos. La sesión normal la abre el navegador después con el correo y la contraseña escritos
 * aquí (Better Auth, misma cookie y misma política de acceso).
 */
export const aceptarInvitacion = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => acceptanceInputSchema.parse(entrada))
  .handler(({ data }) =>
    runUi<{ ok: true }>("invitacion.aceptar", {}, async () => {
      const { db, limiter } = getInvitationRuntime();
      const ip = ipDeLaPeticion();
      let decision = await limiter.consume(`invitacion-aceptar-ip:${ip}`, INVITATION_ACCEPT_IP_LIMITS);
      if (!decision.ok) throw new LimitePeticionesError(decision.retryAfterSeconds);
      // El contador va por el hash del token: el token en claro nunca llega al limitador ni al log.
      decision = await limiter.consume(`invitacion-aceptar-token:${hashDeToken(data.token)}`, INVITATION_ACCEPT_LINK_LIMITS);
      if (!decision.ok) throw new LimitePeticionesError(decision.retryAfterSeconds);
      await aceptarNucleo({ db }, { token: data.token, nombre: data.nombre, password: data.password });
      return { ok: true as const };
    }),
  );