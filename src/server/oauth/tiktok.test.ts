import { describe, expect, it } from "vitest";
import { captureLogger, seedMember } from "../auth/test/helpers";
import { createRecordingTransport } from "../connectors/recording-transport";
import { forWorkspace } from "../db";
import { closeDatabasesAfterAll, ownerDb, testKeyring, webDb } from "../db/test/helpers";
import { oauthState } from "../db/schema/analytics";
import { providerAccount } from "../db/schema/accounts";
import { completeTikTokConnection, revokeTikTokAccount, startTikTokConnection, type TikTokOAuthDeps } from "./tiktok";
import type { TikTokOAuthConfig } from "./tiktok-config";

closeDatabasesAfterAll();

const TOKEN = "CANARIO-TOKEN-TIKTOK-0123456789";
const SECRETO = "CANARIO-SECRETO-APP-TIKTOK-987";
const CONFIG: TikTokOAuthConfig = { appId: "7000000000001", appSecret: SECRETO, redirectUri: "https://atalaya.test/api/conexiones/tiktok/callback" };
const TOKEN_RUTA = "POST business-api.tiktok.com/open_api/v1.3/oauth2/access_token/";

async function montar(opciones: { modulo?: boolean; config?: TikTokOAuthConfig | undefined; respuesta?: { status?: number; body: string } } = {}) {
  const dueno = await seedMember("owner");
  const getData = (w: string) => forWorkspace(webDb(), w, testKeyring);
  const data = getData(dueno.workspaceId);
  if (opciones.modulo !== false) await data.modules.setForWorkspace("campanas", true);
  const { logger, lines } = captureLogger();
  const rec = createRecordingTransport({
    [TOKEN_RUTA]: opciones.respuesta ?? { body: JSON.stringify({ code: 0, message: "OK", data: { access_token: TOKEN, advertiser_ids: ["7100000000001", 7100000000002], scope: [1, 4] } }) },
  });
  const deps: TikTokOAuthDeps = { db: webDb(), getData, config: "config" in opciones ? opciones.config : CONFIG, transport: rec.transport, logger };
  return { ...dueno, data, deps, rec, lines };
}

const estadoDe = (url: string) => new URL(url).searchParams.get("state")!;

async function iniciar(s: Awaited<ReturnType<typeof montar>>) {
  const inicio = await startTikTokConnection(s.deps, { userId: s.userId, workspaceId: s.workspaceId, returnTo: "/campanas" });
  if (!inicio.ok) throw new Error("no inició");
  return inicio;
}

describe("inicio de la autorización de TikTok", () => {
  it("la URL lleva app_id, state y redirect_uri fijo, y nunca el secreto", async () => {
    const s = await montar();
    const url = new URL((await iniciar(s)).url);
    expect(url.origin + url.pathname).toBe("https://business-api.tiktok.com/portal/auth");
    expect(url.searchParams.get("app_id")).toBe(CONFIG.appId);
    expect(url.searchParams.get("redirect_uri")).toBe(CONFIG.redirectUri);
    expect(url.searchParams.get("state")).toMatch(/^[\w-]{43}$/);
    expect(url.toString()).not.toContain(SECRETO);
    expect(s.rec.count()).toBe(0);
  });

  it("sin variables queda desactivado y con el módulo apagado no guarda state", async () => {
    const sin = await montar({ config: undefined });
    expect(await startTikTokConnection(sin.deps, { userId: sin.userId, workspaceId: sin.workspaceId, returnTo: "/" })).toEqual({ ok: false, result: "no_configurado" });
    const apagado = await montar({ modulo: false });
    expect(await startTikTokConnection(apagado.deps, { userId: apagado.userId, workspaceId: apagado.workspaceId, returnTo: "/" })).toEqual({ ok: false, result: "modulo_apagado" });
    expect(await ownerDb().select().from(oauthState).then((f) => f.filter((x) => x.userId === apagado.userId))).toHaveLength(0);
  });
});

describe("vuelta de TikTok", () => {
  it("intercambia el código en el servidor, guarda el token cifrado y no lo deja en logs, base ni respuesta", async () => {
    const s = await montar();
    const inicio = await iniciar(s);
    const r = await completeTikTokConnection(s.deps, { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), authCode: "codigo-1", error: null });
    expect(r).toMatchObject({ result: "conectada", returnTo: "/campanas", advertiserIds: ["7100000000001", "7100000000002"] });
    const [cuenta] = await s.data.providerAccounts.list("tiktok");
    expect(cuenta?.tokenExpiresAt).toBeNull();
    expect(JSON.parse((await s.data.providerAccounts.readCredentials(cuenta!.id))!).access_token).toBe(TOKEN);
    const volcado = JSON.stringify(await ownerDb().select().from(providerAccount)) + s.lines().join("") + JSON.stringify(r);
    expect(volcado).not.toContain(TOKEN);
    expect(volcado).not.toContain(SECRETO);
    // El secreto viaja solo en el cuerpo de la llamada al servidor de TikTok.
    expect(s.rec.calls).toHaveLength(1);
    expect(JSON.parse(String(s.rec.calls[0]!.body))).toEqual({ app_id: CONFIG.appId, secret: SECRETO, auth_code: "codigo-1" });
  });

  it("el state es de un solo uso: repetir la vuelta no intercambia nada", async () => {
    const s = await montar();
    const inicio = await iniciar(s);
    const entrada = { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), authCode: "c", error: null };
    expect((await completeTikTokConnection(s.deps, entrada)).result).toBe("conectada");
    expect((await completeTikTokConnection(s.deps, entrada)).result).toBe("error");
    expect(s.rec.count(TOKEN_RUTA)).toBe(1);
  });

  it("un state ajeno, ausente o de otro usuario se rechaza sin salir a la red", async () => {
    const s = await montar();
    const otro = await seedMember("owner");
    const inicio = await iniciar(s);
    expect((await completeTikTokConnection(s.deps, { userId: s.userId, workspaceId: s.workspaceId, state: null, authCode: "c", error: null })).result).toBe("error");
    expect((await completeTikTokConnection(s.deps, { userId: s.userId, workspaceId: s.workspaceId, state: "inventado", authCode: "c", error: null })).result).toBe("error");
    expect((await completeTikTokConnection(s.deps, { userId: otro.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), authCode: "c", error: null })).result).toBe("error");
    expect(s.rec.count()).toBe(0);
  });

  it("si el usuario no autoriza, no hay cuenta ni intercambio", async () => {
    const s = await montar();
    const inicio = await iniciar(s);
    const r = await completeTikTokConnection(s.deps, { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), authCode: null, error: "access_denied" });
    expect(r.result).toBe("denegada");
    expect(await s.data.providerAccounts.list("tiktok")).toHaveLength(0);
    expect(s.rec.count()).toBe(0);
  });

  it("un código rechazado por TikTok con HTTP 200 se traduce por su code y no guarda nada", async () => {
    const s = await montar({ respuesta: { body: JSON.stringify({ code: 40105, message: "Access token is incorrect or has been revoked." }) } });
    const inicio = await iniciar(s);
    const r = await completeTikTokConnection(s.deps, { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), authCode: "c", error: null });
    expect(r.result).toBe("token_rechazado");
    expect(await s.data.providerAccounts.list("tiktok")).toHaveLength(0);
  });

  it("sin anunciantes concedidos no se guarda la cuenta", async () => {
    const s = await montar({ respuesta: { body: JSON.stringify({ code: 0, data: { access_token: TOKEN, advertiser_ids: [], scope: [1] } }) } });
    const inicio = await iniciar(s);
    const r = await completeTikTokConnection(s.deps, { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), authCode: "c", error: null });
    expect(r.result).toBe("sin_anunciantes");
    expect(await s.data.providerAccounts.list("tiktok")).toHaveLength(0);
  });

  it("reconectar no duplica la cuenta y una respuesta ilegible da error", async () => {
    const s = await montar();
    for (const codigo of ["a", "b"]) {
      const inicio = await iniciar(s);
      await completeTikTokConnection(s.deps, { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), authCode: codigo, error: null });
    }
    const cuentas = await s.data.providerAccounts.list("tiktok");
    expect(cuentas).toHaveLength(1);
    // La conexión se identifica por su anunciante, no por la etiqueta.
    expect(cuentas[0]?.externalId).toBe("7100000000001");
    const rota = await montar({ respuesta: { body: "no es json" } });
    const inicio = await iniciar(rota);
    expect((await completeTikTokConnection(rota.deps, { userId: rota.userId, workspaceId: rota.workspaceId, state: estadoDe(inicio.url), authCode: "c", error: null })).result).toBe("error");
  });

  it("con el módulo apagado entre el inicio y la vuelta no sale ninguna petición", async () => {
    const s = await montar();
    const inicio = await iniciar(s);
    await s.data.modules.setForWorkspace("campanas", false);
    const r = await completeTikTokConnection(s.deps, { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), authCode: "c", error: null });
    expect(r.result).toBe("modulo_apagado");
    expect(s.rec.count()).toBe(0);
  });
});

describe("desconexión de TikTok", () => {
  it("deja la cuenta revocada y sin credenciales, sin llamar a TikTok", async () => {
    const s = await montar();
    const inicio = await iniciar(s);
    await completeTikTokConnection(s.deps, { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), authCode: "c", error: null });
    const [cuenta] = await s.data.providerAccounts.list("tiktok");
    const antes = s.rec.count();
    await revokeTikTokAccount(s.deps, { workspaceId: s.workspaceId, accountId: cuenta!.id });
    expect((await s.data.providerAccounts.get(cuenta!.id))?.status).toBe("revocada");
    expect(await s.data.providerAccounts.readCredentials(cuenta!.id)).toBeUndefined();
    expect(s.rec.count()).toBe(antes);
  });
});
