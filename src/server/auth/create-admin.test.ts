import { spawnSync } from "node:child_process";
import { eq, like } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ENTORNO_DE_PRUEBA } from "../../../vitest.config";
import { buildScripts, builtScript, RAIZ } from "../cli/test/built-scripts";
import { registrationState } from "../db/schema/access";
import { account, member, organization, user } from "../db/schema/auth";
import { CreateAdminError, createAdmin } from "./create-admin";
import { ADMIN_EMAIL, STRONG_PASSWORD, buildAuth, closeDatabasesAfterAll, ownerDb, resetAccessState, seedAdmin, signInAdmin, webDb } from "./test/helpers";

closeDatabasesAfterAll();
beforeEach(resetAccessState);

describe("creación del administrador", () => {
  it("crea el usuario del correo configurado, su cuenta de contraseña y su espacio propietario", async () => {
    const { userId, workspaceId } = await createAdmin(webDb(), { adminEmail: "Admin@Example.COM", password: STRONG_PASSWORD });
    const [usuario] = await ownerDb().select().from(user);
    expect(usuario).toMatchObject({ id: userId, email: ADMIN_EMAIL, emailVerified: true });
    const [cuenta] = await ownerDb().select().from(account).where(eq(account.userId, userId));
    expect(cuenta?.providerId).toBe("credential");
    expect(cuenta?.password).toBeTruthy();
    expect(cuenta?.password).not.toContain(STRONG_PASSWORD);
    const [miembro] = await ownerDb().select().from(member).where(eq(member.userId, userId));
    expect(miembro).toMatchObject({ role: "owner", organizationId: workspaceId });
    expect(await ownerDb().select().from(organization).where(eq(organization.id, workspaceId))).toHaveLength(1);
    // El cierre de registro ya no se escribe: el alta web está cerrada siempre.
    expect(await ownerDb().select().from(registrationState)).toHaveLength(0);
  });

  it("el administrador creado puede iniciar sesión por HTTP con su contraseña", async () => {
    await seedAdmin();
    const auth = buildAuth();
    expect((await signInAdmin(auth)).status).toBe(200);
    expect((await signInAdmin(auth, "contrasena-equivocada-larga")).status).toBe(401);
  });

  it("falla con un mensaje claro y no cambia nada si ya existe un usuario", async () => {
    await seedAdmin();
    const antes = await ownerDb().select().from(account);
    await expect(createAdmin(webDb(), { adminEmail: ADMIN_EMAIL, password: "otra-contrasena-todavia-mas-larga" })).rejects.toThrow(/Ya existe un usuario/);
    expect(await ownerDb().select().from(user)).toHaveLength(1);
    expect(await ownerDb().select().from(account)).toEqual(antes);
  });

  it("rechaza contraseñas de menos de 12 caracteres sin crear nada", async () => {
    await expect(createAdmin(webDb(), { adminEmail: ADMIN_EMAIL, password: "corta-11-ch" })).rejects.toBeInstanceOf(CreateAdminError);
    await expect(createAdmin(webDb(), { adminEmail: ADMIN_EMAIL, password: "corta-11-ch" })).rejects.toThrow(/al menos 12/);
    expect(await ownerDb().select().from(user)).toHaveLength(0);
    expect(await ownerDb().select().from(organization).where(like(organization.name, "Espacio de %"))).toHaveLength(0);
  });

  it("deja un único usuario con ejecuciones simultáneas", async () => {
    const resultados = await Promise.allSettled(Array.from({ length: 10 }, () => seedAdmin()));
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of resultados) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(CreateAdminError);
    expect(await ownerDb().select().from(user)).toHaveLength(1);
    expect(await ownerDb().select().from(member)).toHaveLength(1);
  });
});

describe("comando auth:create-admin", () => {
  beforeAll(buildScripts);
  const ejecutar = (args: string[], input = "") =>
    spawnSync("node", [builtScript("create-admin"), ...args], { cwd: RAIZ, input, env: { ...process.env, ...ENTORNO_DE_PRUEBA }, encoding: "utf8", timeout: 30_000 });

  it("no acepta la contraseña ni el correo por argumento y no crea nada", async () => {
    const resultado = ejecutar(["--password", STRONG_PASSWORD, "--correo", "otro@example.com"]);
    expect(resultado.status).toBe(1);
    expect(resultado.stderr).toContain("no admite argumentos");
    expect(resultado.stdout + resultado.stderr).not.toContain(STRONG_PASSWORD);
    expect(await ownerDb().select().from(user)).toHaveLength(0);
  });

  it("falla con un mensaje claro sin terminal interactivo y no crea nada", async () => {
    const resultado = ejecutar([], `${STRONG_PASSWORD}\n${STRONG_PASSWORD}\n`);
    expect(resultado.status).toBe(1);
    expect(resultado.stderr).toContain("terminal interactivo");
    expect(resultado.stdout + resultado.stderr).not.toContain(STRONG_PASSWORD);
    expect(await ownerDb().select().from(user)).toHaveLength(0);
  });
});
