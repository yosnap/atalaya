import { Writable } from "node:stream";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { forWorkspace } from "../db";
import { reportAccessCode } from "../db/schema/reports";
import { closeDatabasesAfterAll, ownerDb, testKeyring, webDb } from "../db/test/helpers";
import { saveCrmdevAccount } from "../connectors/crmdev/account";
import { createCrmdevSseDouble } from "../connectors/crmdev/sse-double";
import { createRecordingTransport } from "../connectors/recording-transport";
import { saveResendAccount } from "../connectors/resend/account";
import { createRateLimiter } from "../http/rate-limiter";
import { crearLogger } from "../logger";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { requestAccessCode, verifyAccessCode, type AccessCodeDeps } from "./access-code";
import { issueLink, revokeLink } from "./links";
import { createReport } from "./service";

closeDatabasesAfterAll();

const CORREO = "contacto@cliente-prueba.test";
const CLAVE_CRM = "canario-clave-crmdev-codigo-1";
const CLAVE_RESEND = "re_canarioCodigo1234567890abcdef";
const RUTA = "POST api.resend.com/emails";
let ipN = 0;
const nuevaIp = () => `10.9.${Math.floor(ipN / 250)}.${(ipN++ % 250) + 1}`;

async function montar(contacts: Record<string, unknown> = { p1: { primaryClientContact: { email: CORREO }, client: null } }) {
  const s = await seedSpaceWithSite();
  const doble = createCrmdevSseDouble({ key: CLAVE_CRM, clients: [{ id: "c1", name: "Cliente" }], projects: [{ id: "p1", name: "Web", clientId: "c1" }], contacts });
  const resend = createRecordingTransport({ [RUTA]: () => ({ status: 200, body: JSON.stringify({ id: `msg_${Math.random()}` }) }) });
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
  const deps: AccessCodeDeps = { db: webDb(), keyring: testKeyring, crmdev, resend: resendDeps, limiter: createRateLimiter({ db: webDb(), logger }), logger };
  const codigoEnviado = (): string => {
    const cuerpo = JSON.parse(resend.calls.at(-1)!.body!) as { text: string };
    return /(\d{6})/.exec(cuerpo.text)![1]!;
  };
  return { ...s, informe, enlace, deps, resend, lineas, codigoEnviado };
}

describe("código de un solo uso", () => {
  it("envía el código al contacto y lo verifica una sola vez", async () => {
    const s = await montar();
    expect(await requestAccessCode(s.deps, s.enlace.token, nuevaIp())).toEqual({ ok: true });
    expect(s.resend.count()).toBe(1);
    expect(JSON.parse(s.resend.calls[0]!.body!)).toMatchObject({ to: [CORREO] });
    const codigo = s.codigoEnviado();
    expect(await verifyAccessCode(s.deps, s.enlace.token, codigo, nuevaIp())).toMatchObject({ ok: true, linkId: s.enlace.id });
    expect(await verifyAccessCode(s.deps, s.enlace.token, codigo, nuevaIp())).toEqual({ ok: false, motivo: "invalido" });
    expect(s.lineas.join("")).not.toContain(CORREO);
    expect(s.lineas.join("")).not.toContain(codigo);
  });

  it("un código nuevo anula el anterior", async () => {
    const s = await montar();
    await requestAccessCode(s.deps, s.enlace.token, nuevaIp());
    const primero = s.codigoEnviado();
    await requestAccessCode(s.deps, s.enlace.token, nuevaIp());
    const segundo = s.codigoEnviado();
    if (primero !== segundo) expect(await verifyAccessCode(s.deps, s.enlace.token, primero, nuevaIp())).toEqual({ ok: false, motivo: "invalido" });
    expect(await verifyAccessCode(s.deps, s.enlace.token, segundo, nuevaIp())).toMatchObject({ ok: true });
  });

  it("el sexto intento se rechaza aunque sea el correcto", async () => {
    const s = await montar();
    await requestAccessCode(s.deps, s.enlace.token, nuevaIp());
    const bueno = s.codigoEnviado();
    const malo = bueno === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++) expect(await verifyAccessCode(s.deps, s.enlace.token, malo, nuevaIp())).toEqual({ ok: false, motivo: "invalido" });
    expect(await verifyAccessCode(s.deps, s.enlace.token, bueno, nuevaIp())).toEqual({ ok: false, motivo: "invalido" });
  });

  it("dos verificaciones simultáneas del mismo código dan una sola sesión", async () => {
    const s = await montar();
    await requestAccessCode(s.deps, s.enlace.token, nuevaIp());
    const codigo = s.codigoEnviado();
    const r = await Promise.all([verifyAccessCode(s.deps, s.enlace.token, codigo, nuevaIp()), verifyAccessCode(s.deps, s.enlace.token, codigo, nuevaIp())]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
  });

  it("caducado, o con el contacto cambiado, se rechaza", async () => {
    const s = await montar();
    await requestAccessCode(s.deps, s.enlace.token, nuevaIp());
    const codigo = s.codigoEnviado();
    await ownerDb().update(reportAccessCode).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(reportAccessCode.linkId, s.enlace.id));
    expect(await verifyAccessCode(s.deps, s.enlace.token, codigo, nuevaIp())).toEqual({ ok: false, motivo: "invalido" });

    const t = await montar();
    await requestAccessCode(t.deps, t.enlace.token, nuevaIp());
    const c2 = t.codigoEnviado();
    await ownerDb().update(reportAccessCode).set({ recipientHash: "otra-huella" }).where(eq(reportAccessCode.linkId, t.enlace.id));
    expect(await verifyAccessCode(t.deps, t.enlace.token, c2, nuevaIp())).toEqual({ ok: false, motivo: "invalido" });
  });

  it("la respuesta es la misma con enlace válido, revocado o inexistente, y sin contacto no se envía nada", async () => {
    const s = await montar();
    const revocado = await montar();
    await revokeLink(webDb(), { workspaceId: revocado.workspaceId, reportId: revocado.informe.id });
    const sinContacto = await montar({ p1: { primaryClientContact: null, client: null } });
    const respuestas = [
      await requestAccessCode(s.deps, s.enlace.token, nuevaIp()),
      await requestAccessCode(revocado.deps, revocado.enlace.token, nuevaIp()),
      await requestAccessCode(s.deps, "token-que-no-existe", nuevaIp()),
      await requestAccessCode(sinContacto.deps, sinContacto.enlace.token, nuevaIp()),
    ];
    for (const r of respuestas) expect(r).toEqual({ ok: true });
    expect(revocado.resend.count()).toBe(0);
    expect(sinContacto.resend.count()).toBe(0);
  });

  it("limita las peticiones de código por enlace", async () => {
    const s = await montar();
    const r = [];
    for (let i = 0; i < 4; i++) r.push(await requestAccessCode(s.deps, s.enlace.token, nuevaIp()));
    expect(r[3]).toMatchObject({ ok: false, motivo: "limite" });
    expect(s.resend.count()).toBe(3);
  });
});
