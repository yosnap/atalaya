import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { forWorkspace } from "../db";
import { closeDatabasesAfterAll, testKeyring, webDb } from "../db/test/helpers";
import { saveCrmdevAccount, setCrmdevEnabled } from "../connectors/crmdev/account";
import { createCrmdevSseDouble } from "../connectors/crmdev/sse-double";
import { createRecordingTransport } from "../connectors/recording-transport";
import { saveResendAccount, setResendEnabled } from "../connectors/resend/account";
import { createRateLimiter } from "../http/rate-limiter";
import { crearLogger } from "../logger";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { issueLink, revokeLink } from "./links";
import { handleReportRequest, type ReportPublicDeps } from "./public-handlers";
import { createReport } from "./service";

closeDatabasesAfterAll();

let ipN = 0;
// Loopback distinto en cada petición: el límite por IP no interfiere y el transporte sin cifrar sigue admitido.
const nuevaIp = () => `127.${Math.floor(ipN / 250)}.${Math.floor(Math.random() * 250)}.${(ipN++ % 250) + 1}`;
const ORIGEN = "https://atalaya.ejemplo.com";
const CORREO = "contacto@cliente-prueba.test";
const CLAVE_CRM = "canario-clave-crmdev-seguridad-1";
const CLAVE_RESEND = "re_canario_clave_resend_seguridad_1";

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
  const informe = await createReport({ getData }, { workspaceId: s.workspaceId, siteId: s.site.id, datos: { name: "Mensual", sections: ["analiticas"] } });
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
  const llamar = (metodo: string, token: string, accion: string, opciones: { cuerpo?: unknown; cookie?: string } = {}) => {
    const cabeceras: Record<string, string> = { "content-type": "application/json", origin: ORIGEN };
    if (opciones.cookie) cabeceras["cookie"] = opciones.cookie;
    return handleReportRequest(new Request(`http://localhost/informe/${token}/${accion}`, { method: metodo, headers: cabeceras, body: opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo) }), deps, nuevaIp());
  };
  const codigoEnviado = (): string => /(\d{6})/.exec((JSON.parse(resend.calls.at(-1)!.body!) as { text: string }).text)![1]!;
  return { ...s, informe, enlace, resend, crmdev, resendDeps, lineas, llamar, codigoEnviado };
}

const resumen = async (r: Response) => `${r.status} ${(await r.text()).replace(/"requestId":"[^"]*"/, "")}`;

describe("seguridad del informe público", () => {
  it("ni el token, ni el código, ni la cookie, ni las claves, ni el correo salen en logs ni en las respuestas", async () => {
    const s = await montar();
    await s.llamar("POST", s.enlace.token, "codigo");
    const bueno = s.codigoEnviado();
    const malo = bueno === "000000" ? "000001" : "000000";
    const fallo = await s.llamar("POST", s.enlace.token, "verificar", { cuerpo: { codigo: malo } });
    const ok = await s.llamar("POST", s.enlace.token, "verificar", { cuerpo: { codigo: bueno } });
    const cookie = ok.headers.get("set-cookie")!.split(";")[0]!;
    const valorCookie = cookie.split("=")[1]!;
    const datos = await s.llamar("GET", s.enlace.token, "datos", { cookie });
    await s.llamar("POST", s.enlace.token, "salir", { cookie });

    const cuerpos = [await fallo.text(), await ok.text(), await datos.text()].join("\n");
    const logs = s.lineas.join("\n");
    for (const secreto of [s.enlace.token, bueno, malo, valorCookie, CLAVE_CRM, CLAVE_RESEND, CORREO]) {
      expect(logs, `logs con ${secreto.slice(0, 6)}`).not.toContain(secreto);
      expect(cuerpos, `respuestas con ${secreto.slice(0, 6)}`).not.toContain(secreto);
    }
    expect(logs.length).toBeGreaterThan(0);
  });

  it("fuerza bruta: tras cinco fallos ni el código correcto abre, y todo rechazo es idéntico", async () => {
    const s = await montar();
    await s.llamar("POST", s.enlace.token, "codigo");
    const bueno = s.codigoEnviado();
    const malo = bueno === "000000" ? "000001" : "000000";
    const rechazos: string[] = [];
    for (let i = 0; i < 5; i++) rechazos.push(await resumen(await s.llamar("POST", s.enlace.token, "verificar", { cuerpo: { codigo: malo } })));
    rechazos.push(await resumen(await s.llamar("POST", s.enlace.token, "verificar", { cuerpo: { codigo: bueno } })));
    expect(rechazos[0]).toMatch(/^401 /);
    expect(rechazos).toEqual(rechazos.map(() => rechazos[0]));
    expect((await s.llamar("GET", s.enlace.token, "datos")).status).toBe(401);
  });

  it("enumeración: verificar responde igual con enlace válido, revocado, inexistente y código mal formado", async () => {
    const valido = await montar();
    const revocado = await montar();
    await revokeLink(webDb(), { workspaceId: revocado.workspaceId, reportId: revocado.informe.id });
    const respuestas = [
      await resumen(await valido.llamar("POST", valido.enlace.token, "verificar", { cuerpo: { codigo: "123456" } })),
      await resumen(await revocado.llamar("POST", revocado.enlace.token, "verificar", { cuerpo: { codigo: "123456" } })),
      await resumen(await valido.llamar("POST", "token-que-no-existe-jamas-0000", "verificar", { cuerpo: { codigo: "123456" } })),
      await resumen(await valido.llamar("POST", valido.enlace.token, "verificar", { cuerpo: { codigo: "abc" } })),
    ];
    expect(respuestas).toEqual(respuestas.map(() => respuestas[0]));
    const datos = [await resumen(await valido.llamar("GET", valido.enlace.token, "datos")), await resumen(await valido.llamar("GET", "token-que-no-existe-jamas-0000", "datos"))];
    expect(new Set(datos.map((r) => r)).size).toBe(1);
  });

  it("con Resend o CRMDev apagados no sale ninguna petición y la respuesta no delata nada", async () => {
    const normal = await montar();
    const base = await resumen(await normal.llamar("POST", normal.enlace.token, "codigo"));
    expect(normal.resend.count()).toBe(1);

    const sinResend = await montar();
    await setResendEnabled(sinResend.resendDeps, { workspaceId: sinResend.workspaceId, enabled: false });
    expect(await resumen(await sinResend.llamar("POST", sinResend.enlace.token, "codigo"))).toBe(base);
    expect(sinResend.resend.count()).toBe(0);

    const sinCrm = await montar();
    await setCrmdevEnabled(sinCrm.crmdev, { workspaceId: sinCrm.workspaceId, enabled: false });
    expect(await resumen(await sinCrm.llamar("POST", sinCrm.enlace.token, "codigo"))).toBe(base);
    expect(sinCrm.resend.count()).toBe(0);
  });

  it("toda respuesta, también los errores, lleva no-referrer, no-store y noindex", async () => {
    const s = await montar();
    const respuestas = [
      await s.llamar("GET", s.enlace.token, "datos"),
      await s.llamar("POST", s.enlace.token, "verificar", { cuerpo: { codigo: "1" } }),
      await s.llamar("GET", s.enlace.token, "codigo"),
      await s.llamar("POST", s.enlace.token, "no-existe"),
      await s.llamar("POST", "inexistente-0000000000000000", "codigo"),
    ];
    for (const r of respuestas) {
      expect(r.headers.get("referrer-policy")).toBe("no-referrer");
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    }
  });
});
