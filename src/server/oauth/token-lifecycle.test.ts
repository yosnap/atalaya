import { describe, expect, it, vi } from "vitest";
import { AuthExpiredError, QuotaExceededError } from "../connectors/source-reader";
import { forWorkspace } from "../db/workspace-data";
import { closeDatabasesAfterAll, createWorkspace, testKeyring, webDb } from "../db/test/helpers";
import { adPlatformStatuses } from "../connectors/ads/platforms";
import { loadEnv } from "../env";
import { accountsWithExpiringToken, createTokenLifecycle } from "./token-lifecycle";

closeDatabasesAfterAll();

const TOKEN = "CANARIO-token-largo-de-meta-1234567890";
const NUEVO = "CANARIO-token-renovado-0987654321";

async function montar(proveedor: "meta" | "tiktok" = "tiktok") {
  const data = await createWorkspace();
  const cuenta = await data.providerAccounts.create({ provider: proveedor, label: "Cuenta", credentials: JSON.stringify({ access_token: TOKEN }) });
  const warn = vi.fn();
  const logger = { warn, info: vi.fn(), error: vi.fn() } as never;
  const ciclo = createTokenLifecycle({ db: webDb(), getData: (id) => forWorkspace(webDb(), id, testKeyring), logger });
  return { data, cuenta, ciclo, warn };
}

describe("ciclo de vida de tokens", () => {
  it("lee las credenciales de una cuenta activa y no las deja en un error de otra", async () => {
    const { data, cuenta, ciclo } = await montar();
    expect((await ciclo.readTokens(data.workspaceId, cuenta.id)).access_token).toBe(TOKEN);
    await expect(ciclo.readTokens(data.workspaceId, crypto.randomUUID())).rejects.toBeInstanceOf(AuthExpiredError);
  });

  it("AuthExpired deja la cuenta en error y la siguiente lectura no sale", async () => {
    const { data, cuenta, ciclo, warn } = await montar();
    expect(await ciclo.handleFailure(data.workspaceId, cuenta.id, new AuthExpiredError("caducado"))).toBe(true);
    expect((await data.providerAccounts.get(cuenta.id))?.status).toBe("error");
    await expect(ciclo.readTokens(data.workspaceId, cuenta.id)).rejects.toBeInstanceOf(AuthExpiredError);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(TOKEN);
    // Otro tipo de error no toca la cuenta.
    const otra = await data.providerAccounts.create({ provider: "tiktok", label: "Otra", credentials: JSON.stringify({ access_token: TOKEN }) });
    expect(await ciclo.handleFailure(data.workspaceId, otra.id, new QuotaExceededError("limite"))).toBe(false);
    expect((await data.providerAccounts.get(otra.id))?.status).toBe("activa");
  });

  it("dos renovaciones simultáneas hacen una sola llamada a la plataforma", async () => {
    const { data, cuenta, ciclo } = await montar();
    const refresh = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 50));
      return { tokens: { access_token: NUEVO }, expiresAt: new Date("2027-01-31T00:00:00Z") };
    });
    const [a, b] = await Promise.all([ciclo.renew(data.workspaceId, cuenta.id, TOKEN, refresh), ciclo.renew(data.workspaceId, cuenta.id, TOKEN, refresh)]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(a.access_token).toBe(NUEVO);
    expect(b.access_token).toBe(NUEVO);
    const guardada = await data.providerAccounts.get(cuenta.id);
    expect(guardada?.tokenExpiresAt?.toISOString()).toBe("2027-01-31T00:00:00.000Z");
    expect((await ciclo.readTokens(data.workspaceId, cuenta.id)).access_token).toBe(NUEVO);
  });

  it("si la renovación es rechazada la cuenta queda en error y el error sale sin el token", async () => {
    const { data, cuenta, ciclo } = await montar();
    const error = (await ciclo
      .renew(data.workspaceId, cuenta.id, TOKEN, async () => {
        throw new AuthExpiredError("La plataforma rechazó la renovación.");
      })
      .catch((e: unknown) => e)) as Error;
    expect(error).toBeInstanceOf(AuthExpiredError);
    expect(error.message).not.toContain(TOKEN);
    expect((await data.providerAccounts.get(cuenta.id))?.status).toBe("error");
  });

  it("avisa solo de las cuentas activas cuyo token caduca en 7 días; las que no caducan no aparecen", () => {
    const ahora = new Date("2026-12-02T00:00:00Z");
    const base = { status: "activa", enabled: true };
    const cuentas = [
      { id: "pronto", ...base, tokenExpiresAt: new Date("2026-12-08T00:00:00Z") },
      { id: "lejos", ...base, tokenExpiresAt: new Date("2027-02-01T00:00:00Z") },
      { id: "sin-caducidad", ...base, tokenExpiresAt: null },
      { id: "ya-caducada", ...base, tokenExpiresAt: new Date("2026-11-30T00:00:00Z") },
      { id: "en-error", status: "error", enabled: true, tokenExpiresAt: new Date("2026-12-03T00:00:00Z") },
    ];
    expect(accountsWithExpiringToken(cuentas, ahora).map((c) => c.id)).toEqual(["pronto", "ya-caducada"]);
  });
});

describe("plataformas sin configurar", () => {
  const base = {
    NODE_ENV: "test",
    DATABASE_URL: "postgres://u:p@localhost:5460/x",
    BETTER_AUTH_SECRET: "x".repeat(40),
    BETTER_AUTH_URL: "http://localhost:3060",
    ATALAYA_ADMIN_EMAIL: "a@ejemplo.com",
    ATALAYA_MASTER_KEYS: `1:${Buffer.alloc(32, 1).toString("base64")}`,
    ATALAYA_MASTER_KEY_ACTIVE: "1",
  };

  it("el arranque sin variables no falla y las tres plataformas quedan desactivadas con motivo", () => {
    const estados = adPlatformStatuses(loadEnv(base));
    expect(estados.map((e) => e.enabled)).toEqual([false, false, false]);
    for (const e of estados) expect(e.reason).toMatch(/Falta/);
  });

  it("con las variables completas se activan, y una pareja a medias es un error de configuración", () => {
    const env = loadEnv({ ...base, GOOGLE_ADS_DEVELOPER_TOKEN: "dev-token-de-prueba", GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secreto", META_APP_ID: "1", META_APP_SECRET: "s", TIKTOK_APP_ID: "2", TIKTOK_APP_SECRET: "t", GOOGLE_ADS_LOGIN_CUSTOMER_ID: "098-765-4321" });
    expect(adPlatformStatuses(env).map((e) => e.enabled)).toEqual([true, true, true]);
    expect(env.GOOGLE_ADS_LOGIN_CUSTOMER_ID).toBe("0987654321");
    expect(() => loadEnv({ ...base, META_APP_ID: "1" })).toThrow(/META_APP_SECRET/);
    expect(() => loadEnv({ ...base, GOOGLE_ADS_LOGIN_CUSTOMER_ID: "abc" })).toThrow(/GOOGLE_ADS_LOGIN_CUSTOMER_ID/);
  });
});
