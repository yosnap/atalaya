import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { forWorkspace } from "../db";
import { closeDatabasesAfterAll, testKeyring, webDb } from "../db/test/helpers";
import { saveCrmdevAccount } from "../connectors/crmdev/account";
import { createCrmdevSseDouble } from "../connectors/crmdev/sse-double";
import { createRecordingTransport } from "../connectors/recording-transport";
import { saveResendAccount } from "../connectors/resend/account";
import { createRateLimiter } from "../http/rate-limiter";
import { crearLogger } from "../logger";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { REPORT_CODE_INVALID_MESSAGE, REPORT_CODE_REQUEST_MESSAGE } from "../../shared/report-schema";
import { issueLink, revokeLink } from "./links";
import { handleReportRequest, type ReportPublicDeps } from "./public-handlers";
import { createReport } from "./service";

closeDatabasesAfterAll();

const ORIGEN = "https://atalaya.ejemplo.com";
const CORREO = "contacto@cliente-prueba.test";
const CLAVE_CRM = "canario-clave-crmdev-publico-1";
const CLAVE_RESEND = "re_canarioPublico1234567890abcdef";

async function montar() {
  const s = await seedSpaceWithSite();
  const doble = createCrmdevSseDouble({ key: CLAVE_CRM, clients: [{ id: "c1", name: "Cliente" }], projects: [{ id: "p1", name: "Web", clientId: "c1" }], contacts: { p1: { primaryClientContact: { email: CORREO }, client: null } } });
  const resend = createRecordingTransport({ "POST api.resend.com/emails": () => ({ status: 200, body: JSON.stringify({ id: "m1" }) }) });
  const lineas: string[] = [];
  const logger = crearLogger({ level: "debug", destino: new Writable({ write(c, _e, cb) { lineas.push(String(c)); cb(); } }) });
  const getData = (w: string) => forWorkspace(webDb(), w, testKeyring);
  const crmdev = { db: webDb(), getData, transport: doble.transport, logger };
  const resendDeps = { db: webDb(), getData, transport: resend.transport, logger, respaldo: {}, sleep: async () => {} };
  await saveCrmdevAccount(crmdev, { workspaceId: s.workspaceId, url: "https://crm.ejemplo.com/api/mcp/sse", key: CLAVE_CRM });
  await getData(s.workspaceId).sites.replaceExternalRefsOfSource(s.site.id, "crmdev", { source: "crmdev", id: "p1", org: "c1", name: "Web", orgName: "Cliente", nameAt: new Date().toISOString() });
  await saveResendAccount(resendDeps, { workspaceId: s.workspaceId, key: CLAVE_RESEND, from: "i@ejemplo.com" });
  const informe = await createReport({ getData }, { workspaceId: s.workspaceId, siteId: s.site.id, datos: { name: "Mensual <b>", sections: ["analiticas"] } });
  const enlace = await issueLink(webDb(), { workspaceId: s.workspaceId, reportId: informe.id });
  const deps: ReportPublicDeps = {
    db: webDb(),
    config: { trustedProxies: [], trustedOrigins: [ORIGEN], production: false, maxBodyBytes: 256 * 1024 },
    getData,
    keyring: testKeyring,
    crmdev,
    resend: resendDeps,
    limiter: createRateLimiter({ db: webDb(), logger }),
    logger,
  };
  const llamar = (metodo: string, token: string, accion: string, opciones: { cuerpo?: unknown; cookie?: string; origen?: string | null } = {}) => {
    const cabeceras: Record<string, string> = { "content-type": "application/json", "x-forwarded-for": "" };
    delete cabeceras["x-forwarded-for"];
    if (opciones.origen !== null) cabeceras.origin = opciones.origen ?? ORIGEN;
    if (opciones.cookie) cabeceras.cookie = opciones.cookie;
    return handleReportRequest(new Request(`http://localhost/informe/${token}/${accion}`, { method: metodo, headers: cabeceras, body: opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo) }), deps, "127.0.0.1");
  };
  const codigoEnviado = (): string => /(\d{6})/.exec((JSON.parse(resend.calls.at(-1)!.body!) as { text: string }).text)![1]!;
  return { ...s, informe, enlace, deps, resend, lineas, llamar, codigoEnviado };
}

describe("rutas públicas del informe", () => {
  it("flujo completo: código, verificación, cookie y datos, con las cabeceras del informe", async () => {
    const s = await montar();
    await forWorkspace(webDb(), s.workspaceId, testKeyring).reportBranding.upsert({ companyName: "Estudio Norte" });
    const pedir = await s.llamar("POST", s.enlace.token, "codigo");
    expect(pedir.status).toBe(200);
    expect(await pedir.json()).toMatchObject({ mensaje: REPORT_CODE_REQUEST_MESSAGE });
    const verificar = await s.llamar("POST", s.enlace.token, "verificar", { cuerpo: { codigo: s.codigoEnviado() } });
    expect(verificar.status).toBe(200);
    const cookie = verificar.headers.get("set-cookie")!;
    expect(cookie).toMatch(/^atalaya_informe=[^;]+; Path=\/informe; Max-Age=\d+; HttpOnly; Secure; SameSite=Lax$/);
    const datos = await s.llamar("GET", s.enlace.token, "datos", { cookie: cookie.split(";")[0]! });
    expect(datos.status).toBe(200);
    const vista = (await datos.json()) as { nombre: string; secciones: unknown[]; omitidas: string[] };
    expect(vista.nombre).toBe("Mensual <b>");
    expect(vista).toMatchObject({ marca: { nombre: "Estudio Norte", logo: null } });
    expect(JSON.stringify(vista)).not.toContain(s.workspaceId);
    for (const r of [pedir, verificar, datos]) {
      expect(r.headers.get("referrer-policy")).toBe("no-referrer");
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(r.headers.get("x-frame-options")).toBe("DENY");
      const csp = r.headers.get("content-security-policy")!;
      expect(csp).toContain("default-src 'none'");
      expect(csp).not.toMatch(/https?:\/\//);
    }
    const salir = await s.llamar("POST", s.enlace.token, "salir", { cookie: cookie.split(";")[0]! });
    expect(salir.status).toBe(200);
    expect((await s.llamar("GET", s.enlace.token, "datos", { cookie: cookie.split(";")[0]! })).status).toBe(401);
  });

  it("sin cookie, con la de otra aplicación o con la de otro enlace, los datos no se sirven", async () => {
    const a = await montar();
    const b = await montar();
    expect((await a.llamar("GET", a.enlace.token, "datos")).status).toBe(401);
    expect((await a.llamar("GET", a.enlace.token, "datos", { cookie: "better-auth.session_token=abc" })).status).toBe(401);
    await b.llamar("POST", b.enlace.token, "codigo");
    const ver = await b.llamar("POST", b.enlace.token, "verificar", { cuerpo: { codigo: b.codigoEnviado() } });
    const cookieB = ver.headers.get("set-cookie")!.split(";")[0]!;
    const cruzado = await a.llamar("GET", a.enlace.token, "datos", { cookie: cookieB });
    expect(cruzado.status).toBe(401);
    expect(cruzado.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("la respuesta al pedir código es idéntica con enlace válido, revocado e inexistente", async () => {
    const s = await montar();
    const r = await montar();
    await revokeLink(webDb(), { workspaceId: r.workspaceId, reportId: r.informe.id });
    const cuerpos = [await s.llamar("POST", s.enlace.token, "codigo"), await r.llamar("POST", r.enlace.token, "codigo"), await s.llamar("POST", "no-existe-ninguno", "codigo")];
    const textos = await Promise.all(cuerpos.map(async (x) => `${x.status} ${JSON.stringify(await x.json())}`));
    expect(new Set(textos).size).toBe(1);
    const malo = await s.llamar("POST", s.enlace.token, "verificar", { cuerpo: { codigo: "000000" } });
    expect(malo.status).toBe(401);
    expect(await malo.json()).toMatchObject({ error: { message: REPORT_CODE_INVALID_MESSAGE } });
  });

  it("rechaza otro origen, métodos y acciones desconocidas con las cabeceras del informe, y el token no sale en los logs", async () => {
    const s = await montar();
    const otro = await s.llamar("POST", s.enlace.token, "codigo", { origen: "https://evil.example.com" });
    expect(otro.status).toBe(403);
    expect(otro.headers.get("referrer-policy")).toBe("no-referrer");
    expect((await s.llamar("GET", s.enlace.token, "codigo")).status).toBe(405);
    expect((await s.llamar("POST", s.enlace.token, "otra")).status).toBe(404);
    await s.llamar("POST", s.enlace.token, "verificar", { cuerpo: { codigo: "123456" } });
    await s.llamar("POST", s.enlace.token, "verificar", { cuerpo: { nada: 1 } });
    const log = s.lineas.join("");
    expect(log).not.toContain(s.enlace.token);
    expect(log).not.toContain(CORREO);
  });
});
