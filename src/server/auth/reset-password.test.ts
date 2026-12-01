import { spawnSync } from "node:child_process";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { account, session, user } from "../db/schema/auth";
import { ENTORNO_DE_PRUEBA } from "../../../vitest.config";
import { ResetPasswordError, resetPassword } from "./reset-password";
import { ADMIN_EMAIL, STRONG_PASSWORD, authRequest, buildAuth, closeDatabasesAfterAll, ownerDb, resetAccessState, signUp, webDb } from "./test/helpers";

closeDatabasesAfterAll();
beforeEach(resetAccessState);

const auth = buildAuth();
const NUEVA = "otra-contrasena-todavia-mas-larga";

describe("rescate de la contraseña", () => {
  it("cambia la contraseña y cierra las sesiones del usuario", async () => {
    await signUp(auth, ADMIN_EMAIL);
    await auth.handler(authRequest("/sign-in/email", { email: ADMIN_EMAIL, password: STRONG_PASSWORD }));
    expect((await ownerDb().select().from(session)).length).toBeGreaterThanOrEqual(2);

    const { closedSessions } = await resetPassword(webDb(), { email: "Admin@Example.com", password: NUEVA });
    expect(closedSessions).toBeGreaterThanOrEqual(2);
    expect(await ownerDb().select().from(session)).toHaveLength(0);

    expect((await auth.handler(authRequest("/sign-in/email", { email: ADMIN_EMAIL, password: STRONG_PASSWORD }))).status).toBe(401);
    expect((await auth.handler(authRequest("/sign-in/email", { email: ADMIN_EMAIL, password: NUEVA }))).status).toBe(200);
  });

  it("crea la cuenta de contraseña si el usuario solo entraba con Google", async () => {
    await signUp(auth, ADMIN_EMAIL);
    const [usuario] = await ownerDb().select().from(user);
    await ownerDb().delete(account).where(eq(account.userId, usuario!.id));
    await resetPassword(webDb(), { email: ADMIN_EMAIL, password: NUEVA });
    expect((await auth.handler(authRequest("/sign-in/email", { email: ADMIN_EMAIL, password: NUEVA }))).status).toBe(200);
  });

  it("rechaza contraseñas cortas y usuarios inexistentes con un mensaje claro", async () => {
    await signUp(auth, ADMIN_EMAIL);
    await expect(resetPassword(webDb(), { email: ADMIN_EMAIL, password: "corta" })).rejects.toThrow(/al menos 12/);
    await expect(resetPassword(webDb(), { email: "nadie@example.com", password: NUEVA })).rejects.toBeInstanceOf(ResetPasswordError);
  });
});

describe("comando auth:reset-password", () => {
  it("falla con un mensaje claro y sin tocar nada cuando no hay terminal interactivo", () => {
    const resultado = spawnSync("bun", ["scripts/reset-password.ts"], {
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
