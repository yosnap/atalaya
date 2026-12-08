import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, ownerDb, uniqueDomain, webDb } from "../db/test/helpers";
import { forWorkspace } from "../db/workspace-data";
import { Keyring } from "../crypto/keyring";
import { account, collaboratorInvitation, member, organization, siteCollaborator, user } from "../db/schema/auth";
import { siteInputSchema } from "../../shared/site-schema";
import { INVITATION_TTL_DAYS } from "../../shared/collaborators";
import { aceptacionDePrueba, emailDePrueba, sembrarEscenario } from "./test-fixtures";
import {
  ContrasenaInvalidaError,
  CredencialesInvalidasError,
  InvitacionInvalidaError,
  aceptarInvitacion,
  crearInvitacion,
  hashDeToken,
  resolverInvitacion,
} from "./invitations";

closeDatabasesAfterAll();

const DIA_MS = 86_400_000;

describe("crearInvitacion", () => {
  it("guarda solo el hash del token y caduca a los 7 días", async () => {
    const ctx = await sembrarEscenario();
    const email = emailDePrueba();
    const ahora = new Date("2026-12-06T10:00:00Z");
    const invitacion = await crearInvitacion({ db: webDb(), now: () => ahora }, { ...ctx.web, email, permisos: ["informes"], invitedBy: ctx.ownerId });

    const [guardada] = await webDb().select().from(collaboratorInvitation).where(eq(collaboratorInvitation.id, invitacion.id));
    expect(guardada).toBeDefined();
    expect(guardada!.tokenHash).toBe(hashDeToken(invitacion.token));
    // El token en claro no aparece en ningún byte de la fila.
    expect(JSON.stringify(guardada)).not.toContain(invitacion.token);
    expect(guardada!.expiresAt.getTime() - ahora.getTime()).toBe(INVITATION_TTL_DAYS * DIA_MS);
    expect(guardada!.acceptedAt).toBeNull();
    expect(guardada!.revokedAt).toBeNull();
  });

  it("invitar otra vez al mismo correo y web anula la invitación pendiente anterior", async () => {
    const ctx = await sembrarEscenario();
    const email = emailDePrueba();
    const ahora = new Date("2026-12-06T10:00:00Z");
    const primera = await crearInvitacion({ db: webDb(), now: () => ahora }, { ...ctx.web, email, permisos: ["informes"], invitedBy: ctx.ownerId });
    const segunda = await crearInvitacion({ db: webDb(), now: () => ahora }, { ...ctx.web, email, permisos: ["informes", "asesor"], invitedBy: ctx.ownerId });

    const [anterior] = await webDb().select().from(collaboratorInvitation).where(eq(collaboratorInvitation.id, primera.id));
    expect(anterior!.revokedAt).not.toBeNull();
    // La anulada deja de resolverse: solo vale el enlace nuevo.
    expect(await resolverInvitacion(webDb(), primera.token, ahora)).toBeUndefined();
    const vivo = await resolverInvitacion(webDb(), segunda.token, ahora);
    expect(vivo?.permissions).toEqual(["informes", "asesor"]);
  });
});

describe("aceptarInvitacion", () => {
  it("un correo nuevo nace con cuenta, miembro del espacio y acceso a la web con sus permisos", async () => {
    const ctx = await sembrarEscenario();
    const email = emailDePrueba();
    const ahora = new Date("2026-12-06T10:00:00Z");
    const invitacion = await crearInvitacion({ db: webDb(), now: () => ahora }, { ...ctx.web, email, permisos: ["informes", "historial"], invitedBy: ctx.ownerId });

    const resultado = await aceptarInvitacion({ db: webDb(), now: () => ahora }, aceptacionDePrueba(invitacion.token));

    const [persona] = await webDb().select().from(user).where(eq(user.id, resultado.userId));
    expect(persona!.email).toBe(email);
    expect(persona!.name).toBe("Nova");
    const cuentas = await webDb().select().from(account).where(and(eq(account.userId, persona!.id), eq(account.providerId, "credential")));
    expect(cuentas).toHaveLength(1);

    const [miembro] = await webDb().select().from(member).where(eq(member.userId, persona!.id));
    expect(miembro!.organizationId).toBe(ctx.workspaceId);
    expect(miembro!.role).toBe("colaborador");

    const [acceso] = await webDb().select().from(siteCollaborator).where(eq(siteCollaborator.userId, persona!.id));
    expect(acceso!.permissions).toEqual(["informes", "historial"]);
    expect(acceso!.state).toBe("activo");
    expect(acceso!.invitedBy).toBe(ctx.ownerId);
  });

  it("el token es de un solo uso: la segunda aceptación falla con el mismo mensaje que si no existiera", async () => {
    const ctx = await sembrarEscenario();
    const email = emailDePrueba();
    const ahora = new Date("2026-12-06T10:00:00Z");
    const invitacion = await crearInvitacion({ db: webDb(), now: () => ahora }, { ...ctx.web, email, permisos: ["informes"], invitedBy: ctx.ownerId });
    await aceptarInvitacion({ db: webDb(), now: () => ahora }, aceptacionDePrueba(invitacion.token));

    await expect(aceptarInvitacion({ db: webDb(), now: () => ahora }, aceptacionDePrueba(invitacion.token))).rejects.toBeInstanceOf(InvitacionInvalidaError);
    // Y un token inventado falla igual.
    await expect(aceptarInvitacion({ db: webDb(), now: () => ahora }, aceptacionDePrueba("un-token-que-no-existe"))).rejects.toBeInstanceOf(InvitacionInvalidaError);
  });

  it("una invitación caducada o revocada se rechaza", async () => {
    const ctx = await sembrarEscenario();
    const ahora = new Date("2026-12-06T10:00:00Z");
    const caducada = await crearInvitacion({ db: webDb(), now: () => ahora }, { ...ctx.web, email: emailDePrueba("vieja"), permisos: ["informes"], invitedBy: ctx.ownerId });
    await webDb().update(collaboratorInvitation).set({ expiresAt: new Date(ahora.getTime() - 1000) }).where(eq(collaboratorInvitation.id, caducada.id));
    await expect(aceptarInvitacion({ db: webDb(), now: () => ahora }, aceptacionDePrueba(caducada.token))).rejects.toBeInstanceOf(InvitacionInvalidaError);

    const revocada = await crearInvitacion({ db: webDb(), now: () => ahora }, { ...ctx.web, email: emailDePrueba("anulada"), permisos: ["informes"], invitedBy: ctx.ownerId });
    await webDb().update(collaboratorInvitation).set({ revokedAt: ahora }).where(eq(collaboratorInvitation.id, revocada.id));
    await expect(aceptarInvitacion({ db: webDb(), now: () => ahora }, aceptacionDePrueba(revocada.token))).rejects.toBeInstanceOf(InvitacionInvalidaError);
  });

  it("la contraseña debe cumplir la política, con o sin cuenta previa", async () => {
    const ctx = await sembrarEscenario();
    const ahora = new Date("2026-12-06T10:00:00Z");
    const invitacion = await crearInvitacion({ db: webDb(), now: () => ahora }, { ...ctx.web, email: emailDePrueba(), permisos: ["informes"], invitedBy: ctx.ownerId });
    await expect(aceptarInvitacion({ db: webDb(), now: () => ahora }, aceptacionDePrueba(invitacion.token, "corta"))).rejects.toBeInstanceOf(ContrasenaInvalidaError);
    // La invitación sigue viva: el rechazo fue por la contraseña, no por el token.
    expect(await resolverInvitacion(webDb(), invitacion.token, ahora)).toBeDefined();
  });

  it("si el correo ya tiene cuenta, la contraseña escrita debe coincidir; si no, mensaje neutro", async () => {
    const ctx = await sembrarEscenario();
    const email = emailDePrueba();
    const ahora = new Date("2026-12-06T10:00:00Z");
    const userId = randomUUID();
    await ownerDb().insert(user).values({ id: userId, name: "Persona", email, emailVerified: true, createdAt: ahora, updatedAt: ahora });
    await ownerDb().insert(account).values({
      id: randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: await hashPassword("su-contrasena-anterior-larga"),
      createdAt: ahora,
      updatedAt: ahora,
    });
    const invitacion = await crearInvitacion({ db: webDb(), now: () => ahora }, { ...ctx.web, email, permisos: ["informes"], invitedBy: ctx.ownerId });

    await expect(aceptarInvitacion({ db: webDb(), now: () => ahora }, aceptacionDePrueba(invitacion.token, "contrasena-equivocada-y-larga"))).rejects.toBeInstanceOf(CredencialesInvalidasError);
    // El rechazo no consumió la invitación.
    expect(await resolverInvitacion(webDb(), invitacion.token, ahora)).toBeDefined();

    // Con la contraseña correcta, entra y se le enlaza la web.
    const resultado = await aceptarInvitacion({ db: webDb(), now: () => ahora }, aceptacionDePrueba(invitacion.token, "su-contrasena-anterior-larga"));
    expect(resultado.userId).toBe(userId);
    const accesos = await webDb().select().from(siteCollaborator).where(eq(siteCollaborator.userId, userId));
    expect(accesos).toHaveLength(1);
    // No se creó una segunda cuenta ni una segunda fila de miembro.
    const cuentas = await webDb().select().from(user).where(eq(user.email, email));
    expect(cuentas).toHaveLength(1);
  });

  it("revocar y volver a invitar reactiva la misma fila con los permisos nuevos", async () => {
    const ctx = await sembrarEscenario();
    const email = emailDePrueba();
    const ahora = new Date("2026-12-06T10:00:00Z");
    const primera = await crearInvitacion({ db: webDb(), now: () => ahora }, { ...ctx.web, email, permisos: ["informes"], invitedBy: ctx.ownerId });
    const resultado = await aceptarInvitacion({ db: webDb(), now: () => ahora }, aceptacionDePrueba(primera.token));
    await webDb().update(siteCollaborator).set({ state: "revocado", revokedAt: ahora }).where(eq(siteCollaborator.userId, resultado.userId));

    const segunda = await crearInvitacion({ db: webDb(), now: () => ahora }, { ...ctx.web, email, permisos: ["asesor", "informes", "historial"], invitedBy: ctx.ownerId });
    await aceptarInvitacion({ db: webDb(), now: () => ahora }, aceptacionDePrueba(segunda.token));

    const accesos = await webDb().select().from(siteCollaborator).where(eq(siteCollaborator.userId, resultado.userId));
    expect(accesos).toHaveLength(1);
    expect(accesos[0]!.state).toBe("activo");
    expect(accesos[0]!.permissions).toEqual(["asesor", "informes", "historial"]);
    // Y sigue siendo una sola fila de miembro del espacio.
    const miembros = await webDb().select().from(member).where(eq(member.userId, resultado.userId));
    expect(miembros).toHaveLength(1);
  });

  it("el acceso queda acotado a la web invitada, no al espacio entero", async () => {
    const ctx = await sembrarEscenario();
    const email = emailDePrueba();
    const ahora = new Date("2026-12-06T10:00:00Z");
    // Otro espacio, con su propia web.
    const otroId = `espacio-${randomUUID()}`;
    await ownerDb().insert(organization).values({ id: otroId, name: otroId, slug: otroId, createdAt: ahora });
    const otro = forWorkspace(webDb(), otroId, () => Keyring.fromEnv());
    const otraWeb = await otro.sites.create(siteInputSchema.parse({ name: "Otra", domain: uniqueDomain() }));

    const invitacion = await crearInvitacion({ db: webDb(), now: () => ahora }, { ...ctx.web, email, permisos: ["informes"], invitedBy: ctx.ownerId });
    const resultado = await aceptarInvitacion({ db: webDb(), now: () => ahora }, aceptacionDePrueba(invitacion.token));

    const accesos = await webDb().select().from(siteCollaborator).where(eq(siteCollaborator.userId, resultado.userId));
    expect(accesos.map((a) => a.siteId)).toEqual([ctx.web.siteId]);
    expect(accesos.some((a) => a.siteId === otraWeb.id)).toBe(false);
    const miembros = await webDb().select().from(member).where(eq(member.userId, resultado.userId));
    expect(miembros).toHaveLength(1);
    expect(miembros[0]!.organizationId).toBe(ctx.workspaceId);
  });
});