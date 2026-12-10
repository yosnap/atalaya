import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { buildApiDeps, uniqueIp } from "../api/test/helpers";
import { captureLogger, seedMember } from "../auth/test/helpers";
import { createRecordingTransport } from "../connectors/recording-transport";
import { AuthExpiredError } from "../connectors/source-reader";
import { Keyring } from "../crypto/keyring";
import { forWorkspace } from "../db";
import { reencryptAll } from "../db/reencrypt";
import { closeDatabasesAfterAll, ownerDb, testKeyring, uniqueDomain, webDb } from "../db/test/helpers";
import { oauthState } from "../db/schema/analytics";
import { providerAccount } from "../db/schema/accounts";
import { completeGoogleAdsConnection, completeGoogleConnection, disconnectGoogleAccount, startGoogleAdsConnection, startGoogleConnection, type GoogleOAuthDeps } from "./google";
import { GOOGLE_ADS_SCOPE, GOOGLE_READ_SCOPES, hashState, type GoogleOAuthConfig } from "./google-config";
import { handleGoogleCallback, handleGoogleStart, type GoogleEndpointDeps } from "./google-endpoint";
import { createGoogleTokenManager } from "./google-tokens";

afterAll(closeDatabasesAfterAll);

const ACCESS = "ya29.CANARIO-ACCESO-0123456789";
const REFRESH = "1//CANARIO-REFRESCO-0123456789";
const CONFIG: GoogleOAuthConfig = { clientId: "cliente-lectura.apps.example", clientSecret: "GOCSPX-canario-secreto-cliente", redirectUri: "https://atalaya.test/api/conexiones/google/callback" };
const TODOS = GOOGLE_READ_SCOPES.join(" ");

async function montar(opciones: { modulo?: boolean; config?: GoogleOAuthConfig | undefined; scope?: string; refresh?: string | null } = {}) {
  const dueno = await seedMember("owner");
  const getData = (w: string) => forWorkspace(webDb(), w, testKeyring);
  const data = getData(dueno.workspaceId);
  if (opciones.modulo !== false) await data.modules.setForWorkspace("analiticas", true);
  const { logger, lines } = captureLogger();
  const control = { tokenStatus: 200, tokenBody: undefined as string | undefined, revokeStatus: 200 };
  const rec = createRecordingTransport({
    "POST oauth2.googleapis.com/token": (p) => {
      if (control.tokenBody !== undefined || control.tokenStatus !== 200) return { status: control.tokenStatus, body: control.tokenBody ?? '{"error":"invalid_grant"}' };
      const refresh = opciones.refresh === undefined ? REFRESH : opciones.refresh;
      const esCodigo = String(p.body).includes("grant_type=authorization_code");
      return { body: JSON.stringify({ access_token: ACCESS, expires_in: 3600, scope: opciones.scope ?? TODOS, ...(esCodigo && refresh ? { refresh_token: refresh } : {}) }) };
    },
    "GET openidconnect.googleapis.com/v1/userinfo": { body: JSON.stringify({ email: "Paulo@Ejemplo.com" }) },
    "POST oauth2.googleapis.com/revoke": () => ({ status: control.revokeStatus, body: "{}" }),
  });
  const oauth: GoogleOAuthDeps = { db: webDb(), getData, config: "config" in opciones ? opciones.config : CONFIG, transport: rec.transport, logger };
  return { ...dueno, data, getData, oauth, rec, lines, logger, control };
}

const estadoDe = (url: string) => new URL(url).searchParams.get("state")!;

async function conectar(s: Awaited<ReturnType<typeof montar>>) {
  const inicio = await startGoogleConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, returnTo: "/ajustes" });
  if (!inicio.ok) throw new Error("no inició");
  const resultado = await completeGoogleConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), code: "codigo-1", error: null });
  const cuenta = (await s.data.providerAccounts.list("google"))[0];
  return { inicio, resultado, cuenta };
}

async function volcadoDeBase(): Promise<string> {
  const db = ownerDb();
  const [a, b] = await Promise.all([db.select().from(providerAccount), db.select().from(oauthState)]);
  const filas = await db.execute(sql`select * from connection`);
  return JSON.stringify([a, b, filas.rows]);
}

describe("inicio del consentimiento", () => {
  it("la URL solo pide alcances de lectura, con PKCE S256, acceso sin conexión y redirect_uri fijo", async () => {
    const s = await montar();
    const inicio = await startGoogleConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, returnTo: "/ajustes" });
    if (!inicio.ok) throw new Error("no inició");
    const url = new URL(inicio.url);
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    const alcances = url.searchParams.get("scope")!.split(" ");
    expect(alcances).toEqual([...GOOGLE_READ_SCOPES]);
    for (const a of alcances) expect(a === "openid" || a.endsWith(".readonly") || a.endsWith("userinfo.email")).toBe(true);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("redirect_uri")).toBe(CONFIG.redirectUri);
    expect(url.searchParams.get("client_secret")).toBeNull();
  });

  it("guarda solo la huella del state y el verificador cifrado", async () => {
    const s = await montar();
    const inicio = await startGoogleConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, returnTo: "/ajustes" });
    if (!inicio.ok) throw new Error("no inició");
    const state = estadoDe(inicio.url);
    const [fila] = await ownerDb().select().from(oauthState).where(eq(oauthState.stateHash, hashState(state)));
    expect(fila?.codeVerifierEncrypted).toMatch(/^v1:/);
    expect(JSON.stringify(fila)).not.toContain(state);
  });

  it("sin cliente configurado o con el módulo apagado no hay URL ni estado", async () => {
    const sin = await montar({ config: undefined });
    expect(await startGoogleConnection(sin.oauth, { userId: sin.userId, workspaceId: sin.workspaceId, returnTo: "/ajustes" })).toEqual({ ok: false, result: "no_configurado" });
    const apagado = await montar({ modulo: false });
    expect(await startGoogleConnection(apagado.oauth, { userId: apagado.userId, workspaceId: apagado.workspaceId, returnTo: "/ajustes" })).toEqual({ ok: false, result: "modulo_apagado" });
  });

  it("con una cuenta ya conectada no repite el consentimiento", async () => {
    const s = await montar();
    await conectar(s);
    const inicio = await startGoogleConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, returnTo: "/ajustes" });
    if (!inicio.ok) throw new Error("no inició");
    expect(new URL(inicio.url).searchParams.get("prompt")).toBe("select_account");
  });
});

describe("vuelta de Google", () => {
  it("conecta, cifra el refresh token y no deja el access token en base de datos, logs ni respuestas", async () => {
    const s = await montar();
    const { resultado, cuenta } = await conectar(s);
    expect(resultado.result).toBe("conectada");
    expect(resultado.returnTo).toBe("/ajustes");
    expect(cuenta).toMatchObject({ status: "activa", accountEmail: "paulo@ejemplo.com", hasCredentials: true });
    const volcado = await volcadoDeBase();
    expect(volcado).not.toContain(ACCESS);
    expect(volcado).not.toContain(REFRESH);
    expect(volcado).not.toContain("CANARIO");
    expect(await s.data.providerAccounts.readCredentials(cuenta!.id)).toBe(JSON.stringify({ refresh_token: REFRESH }));
    const log = s.lines().join("\n");
    expect(log).not.toContain("CANARIO");
    expect(log).not.toContain("codigo-1");
    // El intercambio llevó el verificador PKCE y el cliente; el perfil se pidió con el access token en la cabecera.
    const intercambio = s.rec.calls.find((c) => c.url.endsWith("/token"))!;
    expect(intercambio.body).toContain("code_verifier=");
    expect(s.rec.calls.find((c) => c.url.endsWith("/userinfo"))!.headers?.authorization).toBe(`Bearer ${ACCESS}`);
  });

  it("un state repetido, desconocido, ajeno o caducado se rechaza, se registra y no sale ninguna petición", async () => {
    const s = await montar();
    const inicio = await startGoogleConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, returnTo: "/ajustes" });
    if (!inicio.ok) throw new Error("no inició");
    const state = estadoDe(inicio.url);
    const base = { userId: s.userId, workspaceId: s.workspaceId, code: "c", error: null };

    const ajeno = await seedMember("admin", s.workspaceId);
    expect((await completeGoogleConnection(s.oauth, { ...base, userId: ajeno.userId, state })).result).toBe("error");
    const otroEspacio = await montar();
    expect((await completeGoogleConnection(otroEspacio.oauth, { ...base, userId: otroEspacio.userId, workspaceId: otroEspacio.workspaceId, state })).result).toBe("error");
    expect((await completeGoogleConnection(s.oauth, { ...base, state: "no-existe" })).result).toBe("error");

    expect((await completeGoogleConnection(s.oauth, { ...base, state })).result).toBe("conectada");
    const repetido = await completeGoogleConnection(s.oauth, { ...base, state });
    expect(repetido.result).toBe("error");

    const caducable = await startGoogleConnection({ ...s.oauth, now: () => new Date(Date.now() - 3_600_000) }, { userId: s.userId, workspaceId: s.workspaceId, returnTo: "/ajustes" });
    if (!caducable.ok) throw new Error("no inició");
    expect((await completeGoogleConnection(s.oauth, { ...base, state: estadoDe(caducable.url) })).result).toBe("error");

    const causas = s.lines().filter((l) => l.includes("oauth.google.state_rechazado")).map((l) => (JSON.parse(l) as { causa: string }).causa);
    expect(causas).toEqual(expect.arrayContaining(["ajeno", "desconocido", "usado", "caducado"]));
    expect(s.rec.count("POST oauth2.googleapis.com/token")).toBe(1);
  });

  it("access_denied se registra y no intercambia nada", async () => {
    const s = await montar();
    const inicio = await startGoogleConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, returnTo: "/webs/ajustes" });
    if (!inicio.ok) throw new Error("no inició");
    const r = await completeGoogleConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), code: null, error: "access_denied" });
    expect(r).toEqual({ result: "denegada", returnTo: "/webs/ajustes" });
    expect(s.lines().some((l) => l.includes("oauth.google.denegada"))).toBe(true);
    expect(s.rec.count()).toBe(0);
  });

  it("con el módulo apagado a mitad del flujo no se intercambia nada", async () => {
    const s = await montar();
    const inicio = await startGoogleConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, returnTo: "/ajustes" });
    if (!inicio.ok) throw new Error("no inició");
    await s.data.modules.setForWorkspace("analiticas", false);
    const r = await completeGoogleConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), code: "c", error: null });
    expect(r.result).toBe("modulo_apagado");
    expect(s.rec.count()).toBe(0);
    expect(await s.data.providerAccounts.list("google")).toHaveLength(0);
  });

  it("si falta un alcance de lectura la cuenta queda parcial", async () => {
    const s = await montar({ scope: "openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/analytics.readonly" });
    const { resultado, cuenta } = await conectar(s);
    expect(resultado.result).toBe("parcial");
    expect(cuenta?.scopesGranted).toContain("https://www.googleapis.com/auth/analytics.readonly");
    expect(cuenta?.scopesGranted).not.toContain("https://www.googleapis.com/auth/webmasters.readonly");
  });

  it("sin refresh token en una cuenta nueva no se crea nada", async () => {
    const s = await montar({ refresh: null });
    const { resultado, cuenta } = await conectar(s);
    expect(resultado.result).toBe("error");
    expect(cuenta).toBeUndefined();
  });

  it("volver a conectar reutiliza la cuenta por correo, la reactiva y revive sus conexiones en error", async () => {
    const s = await montar();
    const { cuenta } = await conectar(s);
    const web = await s.data.sites.create({ name: "Web", domain: uniqueDomain() });
    const conexion = await s.data.connections.create({ siteId: web.id, source: "ga4", providerAccountId: cuenta!.id, credentials: "x" });
    await s.data.connections.setStatus(conexion.id, "active");
    await s.data.providerAccounts.markErrorIfActive(cuenta!.id);
    await s.data.connections.setStatusByAccount(cuenta!.id, "error", { desde: "active", errorCode: "auth_expirada" });

    const { resultado } = await conectar(s);
    expect(resultado.result).toBe("conectada");
    const cuentas = await s.data.providerAccounts.list("google");
    expect(cuentas).toHaveLength(1);
    expect(cuentas[0]?.status).toBe("activa");
    expect((await s.data.connections.get(conexion.id))?.status).toBe("active");
  });

  it("aísla los espacios: el state de uno no sirve en otro y cada espacio ve solo sus cuentas", async () => {
    const a = await montar();
    const b = await montar();
    await conectar(a);
    expect(await b.data.providerAccounts.list("google")).toHaveLength(0);
    expect(await b.data.providerAccounts.get((await a.data.providerAccounts.list("google"))[0]!.id)).toBeUndefined();
  });
});

describe("renovación del access token", () => {
  it("renueva una sola vez para llamadas simultáneas y guarda el token solo en memoria", async () => {
    const s = await montar();
    const { cuenta } = await conectar(s);
    const gestor = createGoogleTokenManager({ db: webDb(), getData: s.getData, config: CONFIG, transport: s.rec.transport, logger: s.logger });
    const antes = s.rec.count("POST oauth2.googleapis.com/token");
    const valores = await Promise.all([1, 2, 3].map(() => gestor.getAuthorization(s.workspaceId, cuenta!.id)));
    expect(new Set(valores)).toEqual(new Set([`Bearer ${ACCESS}`]));
    expect(s.rec.count("POST oauth2.googleapis.com/token") - antes).toBe(1);
    await gestor.getAuthorization(s.workspaceId, cuenta!.id);
    expect(s.rec.count("POST oauth2.googleapis.com/token") - antes).toBe(1);
    expect(await volcadoDeBase()).not.toContain(ACCESS);
    expect(s.lines().join("\n")).not.toContain("CANARIO");
  });

  it("invalid_grant simultáneo desde dos procesos marca la cuenta y sus conexiones una sola vez", async () => {
    const s = await montar();
    const { cuenta } = await conectar(s);
    const web = await s.data.sites.create({ name: "Web", domain: uniqueDomain() });
    const conexion = await s.data.connections.create({ siteId: web.id, source: "ga4", providerAccountId: cuenta!.id, credentials: "x" });
    await s.data.connections.setStatus(conexion.id, "active");
    s.control.tokenStatus = 400;
    s.control.tokenBody = '{"error":"invalid_grant"}';
    const crear = () => createGoogleTokenManager({ db: webDb(), getData: s.getData, config: CONFIG, transport: s.rec.transport, logger: s.logger });
    const resultados = await Promise.allSettled([crear(), crear(), crear()].map((g) => g.getAuthorization(s.workspaceId, cuenta!.id)));
    for (const r of resultados) {
      expect(r.status).toBe("rejected");
      expect((r as PromiseRejectedResult).reason).toBeInstanceOf(AuthExpiredError);
    }
    expect((await s.data.providerAccounts.get(cuenta!.id))?.status).toBe("error");
    const marcada = await s.data.connections.get(conexion.id);
    expect(marcada).toMatchObject({ status: "error", lastErrorCode: "auth_expirada" });
    expect(s.lines().filter((l) => l.includes("oauth.google.invalid_grant"))).toHaveLength(1);
    // Una cuenta en error no vuelve a salir a Google.
    const llamadas = s.rec.count("POST oauth2.googleapis.com/token");
    await expect(crear().getAuthorization(s.workspaceId, cuenta!.id)).rejects.toBeInstanceOf(AuthExpiredError);
    expect(s.rec.count("POST oauth2.googleapis.com/token")).toBe(llamadas);
  });

  it("un fallo pasajero de Google no marca la cuenta", async () => {
    const s = await montar();
    const { cuenta } = await conectar(s);
    s.control.tokenStatus = 503;
    s.control.tokenBody = "{}";
    const gestor = createGoogleTokenManager({ db: webDb(), getData: s.getData, config: CONFIG, transport: s.rec.transport, logger: s.logger });
    await expect(gestor.getAuthorization(s.workspaceId, cuenta!.id)).rejects.not.toBeInstanceOf(AuthExpiredError);
    expect((await s.data.providerAccounts.get(cuenta!.id))?.status).toBe("activa");
  });

  it("con el módulo apagado no sale ninguna petición de renovación", async () => {
    const s = await montar();
    const { cuenta } = await conectar(s);
    await s.data.modules.setForWorkspace("analiticas", false);
    const antes = s.rec.count();
    const gestor = createGoogleTokenManager({ db: webDb(), getData: s.getData, config: CONFIG, transport: s.rec.transport, logger: s.logger });
    await expect(gestor.getAuthorization(s.workspaceId, cuenta!.id)).rejects.toThrow(/apagado/);
    expect(s.rec.count()).toBe(antes);
  });
});

describe("desconexión", () => {
  it("deja la cuenta revocada sin credenciales, revoca en Google y conserva las métricas", async () => {
    const s = await montar();
    const { cuenta } = await conectar(s);
    const web = await s.data.sites.create({ name: "Web", domain: uniqueDomain() });
    const conexion = await s.data.connections.create({ siteId: web.id, source: "ga4", providerAccountId: cuenta!.id, credentials: "x" });
    await s.data.connections.setStatus(conexion.id, "active");
    const r = await disconnectGoogleAccount(s.oauth, { workspaceId: s.workspaceId, accountId: cuenta!.id });
    expect(r).toEqual({ revocadaEnGoogle: true });
    expect(await s.data.providerAccounts.get(cuenta!.id)).toMatchObject({ status: "revocada", hasCredentials: false });
    expect((await s.data.connections.get(conexion.id))?.status).toBe("revoked");
    const revocacion = s.rec.calls.find((c) => c.url.endsWith("/revoke"))!;
    expect(revocacion.body).toBe(`token=${encodeURIComponent(REFRESH)}`);
    expect(s.lines().join("\n")).not.toContain("CANARIO");
  });

  it("con el módulo apagado la cuenta se desconecta en local y no sale la revocación", async () => {
    const s = await montar();
    const { cuenta } = await conectar(s);
    await s.data.modules.setForWorkspace("analiticas", false);
    const antes = s.rec.count();
    expect(await disconnectGoogleAccount(s.oauth, { workspaceId: s.workspaceId, accountId: cuenta!.id })).toEqual({ revocadaEnGoogle: false });
    expect(s.rec.count()).toBe(antes);
    expect((await s.data.providerAccounts.get(cuenta!.id))?.status).toBe("revocada");
  });

  it("no toca cuentas de otro espacio", async () => {
    const a = await montar();
    const b = await montar();
    const { cuenta } = await conectar(a);
    await expect(disconnectGoogleAccount(b.oauth, { workspaceId: b.workspaceId, accountId: cuenta!.id })).rejects.toThrow();
    expect((await a.data.providerAccounts.get(cuenta!.id))?.status).toBe("activa");
  });
});

describe("rutas HTTP", () => {
  async function ruta(rol: "owner" | "admin" | "member" = "owner") {
    const s = await montar();
    const usuario = rol === "owner" ? { userId: s.userId } : await seedMember(rol, s.workspaceId);
    const { deps } = buildApiDeps({ logger: s.logger });
    const endpoint: GoogleEndpointDeps = {
      config: deps.config,
      limiter: deps.limiter,
      oauth: s.oauth,
      logger: s.logger,
      resolveSession: async (h) => (h.get("x-test-sesion") ? { userId: usuario.userId, userName: "U", workspaceId: s.workspaceId, workspaceName: "E", role: rol } : undefined),
    };
    const pedir = (path: string, conSesion = true, extra: Record<string, string> = {}) =>
      new Request(`https://atalaya.test${path}`, { headers: { ...(conSesion ? { "x-test-sesion": "1" } : {}), ...extra } });
    return { s, endpoint, pedir, ip: uniqueIp() };
  }

  it("redirige a Google; redirect_uri no depende de Host ni de cabeceras reenviadas", async () => {
    const { endpoint, pedir, ip } = await ruta();
    const r = await handleGoogleStart(pedir("/api/conexiones/google/iniciar?volver=/ajustes", true, { host: "malo.example", "x-forwarded-host": "malo.example" }), endpoint, ip);
    expect(r.status).toBe(302);
    const destino = new URL(r.headers.get("location")!);
    expect(destino.host).toBe("accounts.google.com");
    expect(destino.searchParams.get("redirect_uri")).toBe(CONFIG.redirectUri);
  });

  it("un return_to absoluto o con esquema se sustituye por el destino por defecto", async () => {
    const { s, endpoint, pedir, ip } = await ruta();
    for (const malo of ["https://evil.example/x", "//evil.example", "javascript:alert(1)"]) {
      const inicio = await handleGoogleStart(pedir(`/api/conexiones/google/iniciar?volver=${encodeURIComponent(malo)}`), endpoint, uniqueIp());
      const state = estadoDe(inicio.headers.get("location")!);
      const [fila] = await ownerDb().select().from(oauthState).where(eq(oauthState.stateHash, hashState(state)));
      expect(fila?.returnTo).toBe("/");
    }
    expect(ip).toBeTruthy();
    expect(s.workspaceId).toBeTruthy();
  });

  it("el callback vuelve a la ruta guardada con el resultado y no filtra tokens en la respuesta", async () => {
    const { endpoint, pedir } = await ruta();
    const inicio = await handleGoogleStart(pedir("/api/conexiones/google/iniciar?volver=/ajustes"), endpoint, uniqueIp());
    const state = estadoDe(inicio.headers.get("location")!);
    const r = await handleGoogleCallback(pedir(`/api/conexiones/google/callback?state=${state}&code=abc`), endpoint, uniqueIp());
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe("/ajustes?google=conectada");
    expect(JSON.stringify([...r.headers])).not.toContain("CANARIO");
    const denegada = await handleGoogleStart(pedir("/api/conexiones/google/iniciar?volver=/ajustes"), endpoint, uniqueIp());
    const d = await handleGoogleCallback(pedir(`/api/conexiones/google/callback?state=${estadoDe(denegada.headers.get("location")!)}&error=access_denied`), endpoint, uniqueIp());
    expect(d.headers.get("location")).toBe("/ajustes?google=denegada");
  });

  it("sin sesión redirige al acceso conservando la ruta; un rol sin permiso recibe 403 sin crear estado", async () => {
    const { s, endpoint, pedir } = await ruta("member");
    const sinSesion = await handleGoogleStart(pedir("/api/conexiones/google/iniciar?volver=/ajustes", false), endpoint, uniqueIp());
    expect(sinSesion.status).toBe(302);
    expect(sinSesion.headers.get("location")).toBe(`/acceder?volver=${encodeURIComponent("/api/conexiones/google/iniciar?volver=/ajustes")}`);
    const prohibido = await handleGoogleStart(pedir("/api/conexiones/google/iniciar?volver=/ajustes"), endpoint, uniqueIp());
    expect(prohibido.status).toBe(403);
    expect(await ownerDb().select().from(oauthState).where(eq(oauthState.workspaceId, s.workspaceId))).toHaveLength(0);
    const cb = await handleGoogleCallback(pedir("/api/conexiones/google/callback?state=x&code=y"), endpoint, uniqueIp());
    expect(cb.status).toBe(403);
    expect(s.rec.count()).toBe(0);
  });

  it("un administrador sí puede iniciar", async () => {
    const { endpoint, pedir } = await ruta("admin");
    expect((await handleGoogleStart(pedir("/api/conexiones/google/iniciar"), endpoint, uniqueIp())).status).toBe(302);
  });

  it("rechaza HTTP sin cifrar, otro Origin y limita por IP", async () => {
    const { endpoint, ip } = await ruta();
    const http = new Request("http://atalaya.test/api/conexiones/google/iniciar", { headers: { "x-test-sesion": "1" } });
    expect((await handleGoogleStart(http, endpoint, "203.0.113.9")).status).toBe(400);
    const origen = new Request("https://atalaya.test/api/conexiones/google/iniciar", { headers: { "x-test-sesion": "1", origin: "https://evil.example" } });
    expect((await handleGoogleStart(origen, endpoint, uniqueIp())).status).toBe(403);
    let ultimo = 0;
    for (let i = 0; i < 11; i += 1) ultimo = (await handleGoogleStart(new Request("https://atalaya.test/api/conexiones/google/iniciar", { headers: { "x-test-sesion": "1" } }), endpoint, ip)).status;
    expect(ultimo).toBe(429);
  });
});

describe("rotación de la clave maestra", () => {
  it("re-cifra también el verificador de un flujo en curso", async () => {
    const s = await montar();
    const inicio = await startGoogleConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, returnTo: "/ajustes" });
    if (!inicio.ok) throw new Error("no inició");
    const antigua = testKeyring();
    const nueva = new Keyring(new Map([[1, antigua.get(1)!], [2, randomBytes(32)]]), 2);
    await reencryptAll(ownerDb(), nueva);
    const [fila] = await ownerDb().select().from(oauthState).where(eq(oauthState.stateHash, hashState(estadoDe(inicio.url))));
    expect(fila?.codeVerifierEncrypted).toMatch(/^v2:/);
    const conNueva = forWorkspace(webDb(), s.workspaceId, () => new Keyring(new Map([[2, nueva.get(2)!]]), 2));
    const consumido = await conNueva.oauthStates.consume({ stateHash: hashState(estadoDe(inicio.url)), userId: s.userId });
    expect(consumido.ok).toBe(true);
    await reencryptAll(ownerDb(), new Keyring(new Map([[1, antigua.get(1)!], [2, nueva.get(2)!]]), 1));
  });
});

describe("consentimiento incremental de Google Ads", () => {
  const ads = async (opciones: Parameters<typeof montar>[0] & { adsEnabled?: boolean; campanas?: boolean } = {}) => {
    const s = await montar(opciones);
    if (opciones.campanas !== false) await s.data.modules.setForWorkspace("campanas", true);
    s.oauth.adsEnabled = opciones.adsEnabled ?? true;
    return s;
  };
  const iniciar = async (s: Awaited<ReturnType<typeof ads>>) => {
    const inicio = await startGoogleAdsConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, returnTo: "/campanas" });
    if (!inicio.ok) throw new Error("no inició");
    return inicio;
  };

  it("el acceso y la conexión de analíticas no piden adwords", async () => {
    expect(GOOGLE_READ_SCOPES).not.toContain(GOOGLE_ADS_SCOPE);
  });

  it("la URL pide solo adwords con include_granted_scopes, PKCE y su propio callback", async () => {
    const s = await ads();
    const url = new URL((await iniciar(s)).url);
    expect(url.searchParams.get("scope")).toBe(GOOGLE_ADS_SCOPE);
    expect(url.searchParams.get("include_granted_scopes")).toBe("true");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe("https://atalaya.test/api/conexiones/google-ads/callback");
  });

  it("con el módulo apagado, sin developer token o sin cliente no hay URL ni estado", async () => {
    const datos = (s: Awaited<ReturnType<typeof ads>>) => ({ userId: s.userId, workspaceId: s.workspaceId, returnTo: "/campanas" });
    const apagado = await ads({ campanas: false });
    expect(await startGoogleAdsConnection(apagado.oauth, datos(apagado))).toEqual({ ok: false, result: "modulo_apagado" });
    const sinToken = await ads({ adsEnabled: false });
    expect(await startGoogleAdsConnection(sinToken.oauth, datos(sinToken))).toEqual({ ok: false, result: "ads_no_configurado" });
    const sinCliente = await ads({ config: undefined });
    expect(await startGoogleAdsConnection(sinCliente.oauth, datos(sinCliente))).toEqual({ ok: false, result: "no_configurado" });
    expect(await ownerDb().select().from(oauthState).where(eq(oauthState.userId, apagado.userId))).toHaveLength(0);
  });

  it("con adwords concedido amplía los alcances de la cuenta sin dejar tokens en logs ni base", async () => {
    const s = await ads({ scope: `${TODOS} ${GOOGLE_ADS_SCOPE}` });
    const inicio = await iniciar(s);
    const r = await completeGoogleAdsConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), code: "c", error: null });
    expect(r).toEqual({ result: "ads_conectada", returnTo: "/campanas" });
    const [cuenta] = await s.data.providerAccounts.list("google");
    expect(cuenta?.scopesGranted).toContain(GOOGLE_ADS_SCOPE);
    const volcado = (await volcadoDeBase()) + s.lines().join("\n") + JSON.stringify(r);
    for (const secreto of [ACCESS, REFRESH]) expect(volcado).not.toContain(secreto);
  });

  it("sin adwords en el alcance devuelve un error concreto y no marca la plataforma", async () => {
    const s = await ads({ scope: TODOS });
    const inicio = await iniciar(s);
    const r = await completeGoogleAdsConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), code: "c", error: null });
    expect(r.result).toBe("ads_sin_permiso");
    expect(await s.data.providerAccounts.list("google")).toHaveLength(0);
  });

  it("un state ya usado se rechaza y el módulo apagado a mitad de camino no hace peticiones", async () => {
    const s = await ads({ scope: `${TODOS} ${GOOGLE_ADS_SCOPE}` });
    const inicio = await iniciar(s);
    await s.data.modules.setForWorkspace("campanas", false);
    const r = await completeGoogleAdsConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), code: "c", error: null });
    expect(r.result).toBe("modulo_apagado");
    expect(s.rec.calls).toHaveLength(0);
    const otra = await completeGoogleAdsConnection(s.oauth, { userId: s.userId, workspaceId: s.workspaceId, state: estadoDe(inicio.url), code: "c", error: null });
    expect(otra.result).toBe("error");
  });
});
