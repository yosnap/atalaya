import { describe, expect, it } from "vitest";
import { captureLogger, seedMember } from "../auth/test/helpers";
import { adsFixture } from "../connectors/ads/test-fixtures";
import { createRecordingTransport } from "../connectors/recording-transport";
import { forWorkspace } from "../db";
import { closeDatabasesAfterAll, ownerDb, testKeyring, webDb } from "../db/test/helpers";
import { providerAccount } from "../db/schema/accounts";
import { connectMetaSystemUser, revokeMetaAccount, type MetaOAuthDeps } from "./meta";

closeDatabasesAfterAll();

const TOKEN = "EAACANARIOmetaToken0123456789abcdef";
const APP = { appId: "111", appSecret: "SECRETO-APP-META-0123456789" };
const DEBUG = "GET graph.facebook.com/v26.0/debug_token";

async function montar(opciones: { fixture?: string; modulo?: boolean; app?: MetaOAuthDeps["app"] } = {}) {
  const dueno = await seedMember("owner");
  const getData = (w: string) => forWorkspace(webDb(), w, testKeyring);
  const data = getData(dueno.workspaceId);
  if (opciones.modulo !== false) await data.modules.setForWorkspace("campanas", true);
  const { logger, lines } = captureLogger();
  const rec = createRecordingTransport({ [DEBUG]: { body: adsFixture(opciones.fixture ?? "meta/debug-token-usuario-sistema.json") } });
  const deps: MetaOAuthDeps = { db: webDb(), getData, app: "app" in opciones ? opciones.app : APP, transport: rec.transport, logger };
  return { ...dueno, data, deps, rec, lines };
}

describe("conexión de Meta con usuario del sistema", () => {
  it("guarda el token cifrado, sin caducidad, y no lo deja en logs, base ni respuesta", async () => {
    const s = await montar();
    const r = await connectMetaSystemUser(s.deps, { userId: s.userId, workspaceId: s.workspaceId, token: TOKEN });
    expect(r.result).toBe("conectada");
    const [cuenta] = await s.data.providerAccounts.list("meta");
    expect(cuenta?.scopesGranted).toContain("ads_read");
    expect(cuenta?.tokenExpiresAt).toBeNull();
    expect(JSON.parse((await s.data.providerAccounts.readCredentials(cuenta!.id))!).access_token).toBe(TOKEN);
    const volcado = JSON.stringify(await ownerDb().select().from(providerAccount)) + s.lines().join("") + JSON.stringify(r);
    expect(volcado).not.toContain(TOKEN);
    expect(volcado).not.toContain(APP.appSecret);
    // Cada llamada lleva el token en la cabecera y el appsecret_proof en la consulta, nunca el secreto.
    const peticion = s.rec.calls[0]!;
    expect(peticion.headers?.authorization).toBe(`Bearer ${TOKEN}`);
    expect(peticion.url).toMatch(/appsecret_proof=[0-9a-f]{64}/);
    expect(peticion.url).not.toContain(APP.appSecret);
  });

  it("vuelve a conectar la misma cuenta sin duplicarla", async () => {
    const s = await montar();
    await connectMetaSystemUser(s.deps, { userId: s.userId, workspaceId: s.workspaceId, token: TOKEN });
    await connectMetaSystemUser(s.deps, { userId: s.userId, workspaceId: s.workspaceId, token: `${TOKEN}2` });
    expect(await s.data.providerAccounts.list("meta")).toHaveLength(1);
  });

  it("la conexión previa se identifica por el usuario del sistema, no por la etiqueta", async () => {
    const s = await montar();
    await connectMetaSystemUser(s.deps, { userId: s.userId, workspaceId: s.workspaceId, token: TOKEN, label: "Una etiqueta" });
    await connectMetaSystemUser(s.deps, { userId: s.userId, workspaceId: s.workspaceId, token: TOKEN, label: "Otra etiqueta" });
    const cuentas = await s.data.providerAccounts.list("meta");
    expect(cuentas).toHaveLength(1);
    expect(cuentas[0]?.externalId).toBeTruthy();
  });

  it("rechaza un token caducado, sin ads_read, personal o de otra app, sin guardar nada", async () => {
    const caducado = await montar({ fixture: "meta/debug-token-caducado.json" });
    expect((await connectMetaSystemUser(caducado.deps, { userId: caducado.userId, workspaceId: caducado.workspaceId, token: TOKEN })).result).toBe("token_caducado");
    expect(await caducado.data.providerAccounts.list("meta")).toHaveLength(0);

    const sinPermiso = await montar();
    const lectura = JSON.parse(adsFixture("meta/debug-token-usuario-sistema.json")) as { data: { scopes: string[]; type: string; expires_at: number } };
    const variante = (cambios: Partial<typeof lectura.data>) => ({ data: { ...lectura.data, ...cambios } });
    const con = async (cuerpo: unknown, app = APP) => {
      const s = await montar();
      const rec = createRecordingTransport({ [DEBUG]: { body: JSON.stringify(cuerpo) } });
      const r = await connectMetaSystemUser({ ...s.deps, transport: rec.transport, app }, { userId: s.userId, workspaceId: s.workspaceId, token: TOKEN });
      return { r, cuentas: await s.data.providerAccounts.list("meta") };
    };
    expect((await con(variante({ scopes: ["email"] }))).r.result).toBe("sin_ads_read");
    expect((await con(variante({ type: "USER", expires_at: 1900000000 }))).r.result).toBe("no_es_usuario_del_sistema");
    const otra = await con(variante({}), { appId: "999", appSecret: APP.appSecret });
    expect(otra.r.result).toBe("app_distinta");
    expect(otra.cuentas).toHaveLength(0);
    expect(sinPermiso.rec.calls).toHaveLength(0);
  });

  it("acepta un token con ads_management, avisa en el registro y lo señala al usuario", async () => {
    const s = await montar();
    const lectura = JSON.parse(adsFixture("meta/debug-token-usuario-sistema.json")) as { data: { scopes: string[] } };
    const rec = createRecordingTransport({ [DEBUG]: { body: JSON.stringify({ data: { ...lectura.data, scopes: [...lectura.data.scopes, "ads_management"] } }) } });
    const r = await connectMetaSystemUser({ ...s.deps, transport: rec.transport }, { userId: s.userId, workspaceId: s.workspaceId, token: TOKEN });
    expect(r).toMatchObject({ result: "conectada", alcanceExcesivo: true });
    expect(s.lines().join("")).toContain("oauth.meta.alcance_excesivo");
  });

  it("sin META_APP_ID y META_APP_SECRET queda desactivado y sin salidas", async () => {
    const s = await montar({ app: undefined });
    expect((await connectMetaSystemUser(s.deps, { userId: s.userId, workspaceId: s.workspaceId, token: TOKEN })).result).toBe("no_configurado");
    expect(s.rec.calls).toHaveLength(0);
  });

  it("con el módulo apagado no hace peticiones", async () => {
    const s = await montar({ modulo: false });
    expect((await connectMetaSystemUser(s.deps, { userId: s.userId, workspaceId: s.workspaceId, token: TOKEN })).result).toBe("modulo_apagado");
    expect(s.rec.calls).toHaveLength(0);
  });

  it("la revocación es local: la cuenta queda revocada sin credenciales y sin llamar a Meta", async () => {
    const s = await montar();
    const { accountId } = await connectMetaSystemUser(s.deps, { userId: s.userId, workspaceId: s.workspaceId, token: TOKEN });
    const antes = s.rec.calls.length;
    await revokeMetaAccount(s.deps, { workspaceId: s.workspaceId, accountId: accountId! });
    const cuenta = await s.data.providerAccounts.get(accountId!);
    expect(cuenta?.status).toBe("revocada");
    expect(cuenta?.hasCredentials).toBe(false);
    expect(s.rec.calls).toHaveLength(antes);
  });
});
