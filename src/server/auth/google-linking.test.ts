import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { account, user } from "../db/schema/auth";
import type { Auth } from "./create-auth";
import {
  ADMIN_EMAIL,
  TEST_ORIGIN,
  buildAuth,
  captureLogger,
  closeDatabasesAfterAll,
  ownerDb,
  resetAccessState,
  seedAdmin,
  seedMember,
} from "./test/helpers";

closeDatabasesAfterAll();
beforeEach(resetAccessState);
afterEach(() => vi.unstubAllGlobals());

const GOOGLE = { clientId: "id-de-prueba", clientSecret: "secreto-de-prueba" };

function base64Url(objeto: unknown): string {
  return Buffer.from(JSON.stringify(objeto)).toString("base64url");
}

/** Simula solo los endpoints de Google; el resto de peticiones sigue el camino real. */
function stubGoogle(perfil: { email: string; email_verified: boolean }) {
  const idToken = [base64Url({ alg: "none" }), base64Url({ sub: "google-sub-1", name: "Persona", ...perfil }), "firma"].join(".");
  const fetchReal = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
      const url = String(entrada instanceof Request ? entrada.url : entrada);
      if (url.includes("oauth2.googleapis.com/token")) {
        return Response.json({ access_token: "token-de-acceso", refresh_token: "token-de-refresco", id_token: idToken, expires_in: 3600, token_type: "Bearer" });
      }
      if (url.includes("googleapis.com")) return Response.json({ sub: "google-sub-1", name: "Persona", ...perfil });
      return fetchReal(entrada, init);
    }),
  );
}

/** Recorre el flujo real de Google: inicio de sesión social y callback con el estado emitido. */
async function entrarConGoogle(auth: Auth, perfil: { email: string; email_verified: boolean }): Promise<Response> {
  const inicio = await auth.handler(
    new Request(`${TEST_ORIGIN}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: TEST_ORIGIN },
      body: JSON.stringify({ provider: "google", callbackURL: "/" }),
    }),
  );
  const { url } = (await inicio.json()) as { url: string };
  const state = new URL(url).searchParams.get("state");
  const cookie = inicio.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  stubGoogle(perfil);
  return auth.handler(new Request(`${TEST_ORIGIN}/api/auth/callback/google?code=codigo&state=${state}`, { headers: { cookie, origin: TEST_ORIGIN } }));
}

/** Rechazo propio (403) o de la librería (redirección con error). */
function rechazada(respuesta: Response): boolean {
  return respuesta.status === 403 || /error=/.test(respuesta.headers.get("location") ?? "");
}

describe("enlace restringido de Google", () => {
  it("enlaza Google al administrador existente si el correo viene verificado, sin tokens ni usuario nuevo", async () => {
    await seedAdmin();
    const auth = buildAuth({ google: GOOGLE });
    const respuesta = await entrarConGoogle(auth, { email: "Admin@Example.COM", email_verified: true });
    expect(rechazada(respuesta)).toBe(false);
    const usuarios = await ownerDb().select().from(user);
    expect(usuarios).toHaveLength(1);
    const [google] = await ownerDb().select().from(account).where(eq(account.providerId, "google"));
    expect(google).toMatchObject({ userId: usuarios[0]!.id, accessToken: null, refreshToken: null, idToken: null });
  });

  it("no enlaza Google a otro usuario existente aunque el correo venga verificado, y lo registra sin el correo", async () => {
    const { userId } = await seedMember("member");
    const [otro] = await ownerDb().select().from(user).where(eq(user.id, userId));
    const { logger, lines } = captureLogger();
    const auth = buildAuth({ google: GOOGLE, logger });
    const respuesta = await entrarConGoogle(auth, { email: otro!.email, email_verified: true });
    expect(rechazada(respuesta)).toBe(true);
    expect(await ownerDb().select().from(account).where(eq(account.providerId, "google"))).toHaveLength(0);
    const registro = lines().join("");
    expect(registro).toContain("auth.enlace-rechazado");
    expect(registro).not.toContain(otro!.email);
  });

  it("no enlaza Google al administrador si Google no da el correo por verificado", async () => {
    await seedAdmin();
    const auth = buildAuth({ google: GOOGLE });
    const respuesta = await entrarConGoogle(auth, { email: ADMIN_EMAIL, email_verified: false });
    expect(rechazada(respuesta)).toBe(true);
    expect(await ownerDb().select().from(account).where(eq(account.providerId, "google"))).toHaveLength(0);
  });

  it("no crea usuario ni cuenta con un correo sin usuario, verificado o no", async () => {
    const auth = buildAuth({ google: GOOGLE });
    for (const verificado of [true, false]) {
      const respuesta = await entrarConGoogle(auth, { email: "nuevo@example.com", email_verified: verificado });
      expect(rechazada(respuesta)).toBe(true);
    }
    expect(await ownerDb().select().from(user)).toHaveLength(0);
    expect(await ownerDb().select().from(account)).toHaveLength(0);
  });
});
