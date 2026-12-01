import { spawnSync } from "node:child_process";
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { account, member, session, user } from "../db/schema/auth";
import { ENTORNO_DE_PRUEBA } from "../../../vitest.config";
import { buildScripts, builtScript, RAIZ } from "../cli/test/built-scripts";
import { ResetPasswordError, resetPassword } from "./reset-password";
import { ADMIN_EMAIL, STRONG_PASSWORD, authRequest, buildAuth, closeDatabasesAfterAll, ownerDb, resetAccessState, seedAdmin, seedMember, webDb } from "./test/helpers";

closeDatabasesAfterAll();
beforeEach(resetAccessState);

const auth = buildAuth();
const NUEVA = "otra-contrasena-todavia-mas-larga";

describe("rescate de la contraseña", () => {
  it("cambia la contraseña y cierra las sesiones del usuario", async () => {
    await seedAdmin();
    await auth.handler(authRequest("/sign-in/email", { email: ADMIN_EMAIL, password: STRONG_PASSWORD }));
    expect((await ownerDb().select().from(session)).length).toBeGreaterThanOrEqual(1);

    const { closedSessions } = await resetPassword(webDb(), { email: "Admin@Example.com", password: NUEVA });
    expect(closedSessions).toBeGreaterThanOrEqual(1);
    expect(await ownerDb().select().from(session)).toHaveLength(0);

    expect((await auth.handler(authRequest("/sign-in/email", { email: ADMIN_EMAIL, password: STRONG_PASSWORD }))).status).toBe(401);
    expect((await auth.handler(authRequest("/sign-in/email", { email: ADMIN_EMAIL, password: NUEVA }))).status).toBe(200);
  });

  it("crea la cuenta de contraseña si el usuario solo entraba con Google", async () => {
    await seedAdmin();
    const [usuario] = await ownerDb().select().from(user);
    await ownerDb().delete(account).where(eq(account.userId, usuario!.id));
    await resetPassword(webDb(), { email: ADMIN_EMAIL, password: NUEVA });
    expect((await auth.handler(authRequest("/sign-in/email", { email: ADMIN_EMAIL, password: NUEVA }))).status).toBe(200);
  });

  it("devuelve su espacio de trabajo a un usuario que se quedó sin él", async () => {
    await seedAdmin();
    const [usuario] = await ownerDb().select().from(user);
    await ownerDb().delete(member).where(eq(member.userId, usuario!.id));
    await resetPassword(webDb(), { email: ADMIN_EMAIL, password: NUEVA });
    const membresias = await ownerDb().select().from(member).where(eq(member.userId, usuario!.id));
    expect(membresias).toHaveLength(1);
    expect(membresias[0]!.role).toBe("owner");

    await resetPassword(webDb(), { email: ADMIN_EMAIL, password: NUEVA });
    expect(await ownerDb().select().from(member).where(eq(member.userId, usuario!.id))).toHaveLength(1);
  });

  it("marca como verificado al administrador rescatado, pero no a otro usuario", async () => {
    await seedAdmin();
    const [admin] = await ownerDb().select().from(user);
    await ownerDb().update(user).set({ emailVerified: false }).where(eq(user.id, admin!.id));
    const { userId } = await seedMember("member");
    await ownerDb().update(user).set({ emailVerified: false }).where(eq(user.id, userId));
    const [otro] = await ownerDb().select().from(user).where(eq(user.id, userId));

    await resetPassword(webDb(), { email: otro!.email, password: NUEVA, adminEmail: ADMIN_EMAIL });
    expect((await ownerDb().select().from(user).where(eq(user.id, userId)))[0]!.emailVerified).toBe(false);
    expect((await ownerDb().select().from(user).where(eq(user.id, admin!.id)))[0]!.emailVerified).toBe(false);

    await resetPassword(webDb(), { email: "Admin@Example.com", password: NUEVA, adminEmail: ADMIN_EMAIL });
    expect((await ownerDb().select().from(user).where(eq(user.id, admin!.id)))[0]!.emailVerified).toBe(true);
  });

  it("con el correo del administrador vacío no marca como verificado a nadie", async () => {
    await seedAdmin();
    const [admin] = await ownerDb().select().from(user);
    await ownerDb().update(user).set({ emailVerified: false }).where(eq(user.id, admin!.id));
    for (const adminEmail of ["", "  "]) {
      await resetPassword(webDb(), { email: ADMIN_EMAIL, password: NUEVA, adminEmail });
      expect((await ownerDb().select().from(user).where(eq(user.id, admin!.id)))[0]!.emailVerified).toBe(false);
    }
  });

  it("rechaza contraseñas cortas y usuarios inexistentes con un mensaje claro", async () => {
    await seedAdmin();
    await expect(resetPassword(webDb(), { email: ADMIN_EMAIL, password: "corta" })).rejects.toThrow(/al menos 12/);
    await expect(resetPassword(webDb(), { email: "nadie@example.com", password: NUEVA })).rejects.toBeInstanceOf(ResetPasswordError);
  });
});

describe("comando auth:reset-password", () => {
  beforeAll(buildScripts);

  it("falla con un mensaje claro y sin tocar nada cuando no hay terminal interactivo", () => {
    const resultado = spawnSync("node", [builtScript("reset-password")], {
      cwd: RAIZ,
      input: `${ADMIN_EMAIL}\n${NUEVA}\n${NUEVA}\n`,
      env: { ...process.env, ...ENTORNO_DE_PRUEBA },
      encoding: "utf8",
      timeout: 30_000,
    });
    expect(resultado.status).toBe(1);
    expect(resultado.stderr).toContain("terminal interactivo");
    expect(resultado.stdout + resultado.stderr).not.toContain(NUEVA);
  });
});
