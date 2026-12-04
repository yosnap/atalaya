import { Writable } from "node:stream";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { forWorkspace } from "../db";
import { reportDelivery, reportLink, reportRecipientState } from "../db/schema/reports";
import { closeDatabasesAfterAll, ownerDb, testKeyring, webDb, workerDb } from "../db/test/helpers";
import { saveCrmdevAccount } from "../connectors/crmdev/account";
import { createCrmdevSseDouble } from "../connectors/crmdev/sse-double";
import { createRecordingTransport } from "../connectors/recording-transport";
import { saveResendAccount, setResendEnabled } from "../connectors/resend/account";
import { crearLogger } from "../logger";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { deliverReport, markStaleDeliveries } from "./deliver";
import { resolveLink } from "./links";
import { buildReportEmail } from "./email-template";
import { createReport } from "./service";

closeDatabasesAfterAll();

const CLAVE_CRM = "canario-clave-crmdev-envio-1";
const CLAVE_RESEND = "re_canarioEnvio1234567890abcdefg";
const RUTA = "POST api.resend.com/emails";
const ORIGEN = "https://atalaya.ejemplo.com";

async function montar(opciones: { contactos?: Record<string, unknown>; resend?: Parameters<typeof createRecordingTransport>[0]; nombre?: string; vincular?: boolean } = {}) {
  const s = await seedSpaceWithSite();
  const doble = createCrmdevSseDouble({ key: CLAVE_CRM, clients: [{ id: "c1", name: "Cliente" }], projects: [{ id: "p1", name: "Web", clientId: "c1" }], contacts: { p1: opciones.contactos ?? { primaryClientContact: { email: "cliente@ejemplo.com" }, client: null } } });
  const resend = createRecordingTransport(opciones.resend ?? { [RUTA]: () => ({ status: 200, body: JSON.stringify({ id: "msg_1" }) }) });
  const lineas: string[] = [];
  const logger = crearLogger({ level: "debug", destino: new Writable({ write(c, _e, cb) { lineas.push(String(c)); cb(); } }) });
  const getData = (w: string) => forWorkspace(workerDb(), w, testKeyring);
  const getWeb = (w: string) => forWorkspace(webDb(), w, testKeyring);
  const crmdev = { db: webDb(), getData: getWeb, transport: doble.transport, logger };
  const resendDeps = { db: webDb(), getData: getWeb, transport: resend.transport, logger, respaldo: {}, sleep: async () => {} };
  await saveCrmdevAccount(crmdev, { workspaceId: s.workspaceId, url: "https://crm.ejemplo.com/api/mcp/sse", key: CLAVE_CRM });
  if (opciones.vincular !== false) await getWeb(s.workspaceId).sites.replaceExternalRefsOfSource(s.site.id, "crmdev", { source: "crmdev", id: "p1", org: "c1", name: "Web", orgName: "Cliente", nameAt: new Date().toISOString() });
  await saveResendAccount(resendDeps, { workspaceId: s.workspaceId, key: CLAVE_RESEND, from: "i@ejemplo.com" });
  const informe = await createReport({ getData: getWeb }, { workspaceId: s.workspaceId, siteId: s.site.id, datos: { name: opciones.nombre ?? "Mensual", sections: ["analiticas"] } });
  const [envio] = await ownerDb().insert(reportDelivery).values({ workspaceId: s.workspaceId, reportId: informe.id, periodKey: "2026-11", scheduledFor: new Date() }).returning();
  const deps = { db: workerDb(), keyring: testKeyring, crmdev: { ...crmdev, db: workerDb(), getData }, resend: { ...resendDeps, db: workerDb(), getData }, publicOrigin: ORIGEN, logger };
  const estado = async () => (await ownerDb().select().from(reportDelivery).where(eq(reportDelivery.id, envio!.id)))[0]!;
  return { ...s, informe, envio: envio!, deps, resend, doble, lineas, estado, llamar: () => deliverReport(deps, { workspaceId: s.workspaceId, deliveryId: envio!.id }) };
}

describe("envío del informe", () => {
  it("envía con el enlace, la clave de idempotencia y sin filtrar claves ni el correo", async () => {
    const s = await montar();
    expect(await s.llamar()).toBe("enviado");
    const fila = await s.estado();
    expect(fila).toMatchObject({ status: "enviado", providerMessageId: "msg_1", attempts: 1, errorCode: null });
    expect(fila.sentAt).toBeInstanceOf(Date);
    expect(fila.recipientHash).toMatch(/^[0-9a-f]+$/);
    const llamada = s.resend.calls[0]!;
    expect(llamada.headers).toMatchObject({ "idempotency-key": `report-delivery-${s.envio.id}` });
    const cuerpo = JSON.parse(llamada.body!) as { to: string[]; text: string; html: string };
    expect(cuerpo.to).toEqual(["cliente@ejemplo.com"]);
    expect(cuerpo.text).toMatch(new RegExp(`${ORIGEN}/informe/[A-Za-z0-9_-]{43}`));
    expect(cuerpo.text).not.toMatch(/\b\d{6}\b/);
    expect(cuerpo.html).toContain('rel="noreferrer noopener"');
    const log = s.lineas.join("");
    for (const secreto of [CLAVE_CRM, CLAVE_RESEND, "cliente@ejemplo.com"]) expect(log).not.toContain(secreto);
    expect(log).not.toMatch(/\/informe\/[A-Za-z0-9_-]{30,}/);
    // El enlace anterior queda revocado al regenerar; el activo es uno solo.
    expect((await ownerDb().select().from(reportLink).where(eq(reportLink.reportId, s.informe.id))).filter((l) => !l.revokedAt)).toHaveLength(1);
  });

  it("una segunda llamada o dos a la vez no envían dos veces", async () => {
    const s = await montar();
    const res = await Promise.all([s.llamar(), s.llamar()]);
    expect(res.filter((r) => r === "enviado")).toHaveLength(1);
    expect(await s.llamar()).toBe("omitido");
    expect(s.resend.count()).toBe(1);
  });

  it("muerte tras la llamada a Resend: el reintento reusa la misma Idempotency-Key", async () => {
    const s = await montar();
    await s.llamar();
    // Se simula que el proceso murió antes de guardar el resultado: la fila quedó en enviando, abandonada.
    await ownerDb().update(reportDelivery).set({ status: "enviando", providerMessageId: null, sentAt: null, startedAt: new Date(Date.now() - 3_600_000) }).where(eq(reportDelivery.id, s.envio.id));
    expect(await s.llamar()).toBe("enviado");
    expect(new Set(s.resend.calls.map((c) => c.headers!["idempotency-key"])).size).toBe(1);
    expect((await s.estado()).attempts).toBe(2);
  });

  it("el reintento tras la caída reutiliza el mismo enlace y no revoca el ya enviado", async () => {
    const s = await montar();
    await s.llamar();
    const enlaceDe = (i: number) => (JSON.parse(s.resend.calls[i]!.body!) as { text: string }).text.match(/\/informe\/([A-Za-z0-9_-]{43})/)![1]!;
    await ownerDb().update(reportDelivery).set({ status: "enviando", providerMessageId: null, sentAt: null, startedAt: new Date(Date.now() - 3_600_000) }).where(eq(reportDelivery.id, s.envio.id));
    await s.llamar();
    expect(enlaceDe(1)).toBe(enlaceDe(0));
    const enlaces = await ownerDb().select().from(reportLink).where(eq(reportLink.reportId, s.informe.id));
    expect(enlaces).toHaveLength(1);
    expect(enlaces[0]!.revokedAt).toBeNull();
    expect(await resolveLink(workerDb(), enlaceDe(0))).toBeDefined();
    expect(s.lineas.join("")).not.toContain(enlaceDe(0));
  });

  it("regenera el enlace si le quedan 14 días o menos y revoca el anterior", async () => {
    const s = await montar();
    await s.llamar();
    await ownerDb().update(reportLink).set({ expiresAt: new Date(Date.now() + 10 * 86_400_000) }).where(eq(reportLink.reportId, s.informe.id));
    await ownerDb().update(reportDelivery).set({ status: "fallido", startedAt: null }).where(eq(reportDelivery.id, s.envio.id));
    await s.llamar();
    const enlaces = await ownerDb().select().from(reportLink).where(eq(reportLink.reportId, s.informe.id));
    expect(enlaces).toHaveLength(2);
    expect(enlaces.filter((l) => !l.revokedAt)).toHaveLength(1);
    expect(enlaces.find((l) => l.revokedAt)!.revokedReason).toBe("regenerado");
  });

  it("una fila en enviando reciente no se retoma y pasa a incierto a las 23 horas", async () => {
    const s = await montar();
    await ownerDb().update(reportDelivery).set({ status: "enviando", startedAt: new Date() }).where(eq(reportDelivery.id, s.envio.id));
    expect(await s.llamar()).toBe("omitido");
    expect(await markStaleDeliveries(workerDb())).toBe(0);
    await ownerDb().update(reportDelivery).set({ startedAt: new Date(Date.now() - 24 * 3_600_000) }).where(eq(reportDelivery.id, s.envio.id));
    expect(await markStaleDeliveries(workerDb())).toBeGreaterThanOrEqual(1);
    expect((await s.estado()).status).toBe("incierto");
    expect(await s.llamar()).toBe("omitido");
  });

  it("un enviando abandonado hace más de cinco minutos se retoma con la misma clave de idempotencia", async () => {
    const s = await montar();
    await ownerDb().update(reportDelivery).set({ status: "enviando", startedAt: new Date(Date.now() - 6 * 60_000), attempts: 1 }).where(eq(reportDelivery.id, s.envio.id));
    expect(await s.llamar()).toBe("enviado");
    expect(s.resend.calls).toHaveLength(1);
    expect((await s.estado()).attempts).toBe(2);
  });

  it("cada envío actualiza la huella del contacto vigente", async () => {
    const s = await montar();
    await ownerDb().insert(reportRecipientState).values({ reportId: s.informe.id, workspaceId: s.workspaceId, recipientHash: "huella-anterior" });
    expect(await s.llamar()).toBe("enviado");
    const [estado] = await ownerDb().select().from(reportRecipientState).where(eq(reportRecipientState.reportId, s.informe.id));
    expect(estado!.recipientHash).not.toBe("huella-anterior");
    expect(estado!.recipientHash).toBe((await s.estado()).recipientHash);
  });

  it("sin contacto en CRMDev queda sin_destinatario y no sale ningún correo", async () => {
    const sinContacto = await montar({ contactos: { primaryClientContact: null, client: null } });
    expect(await sinContacto.llamar()).toBe("sin_destinatario");
    expect(await sinContacto.estado()).toMatchObject({ status: "sin_destinatario", errorCode: "sin_contacto" });
    const sinVinculo = await montar({ vincular: false });
    expect(await sinVinculo.llamar()).toBe("sin_destinatario");
    expect((await sinVinculo.estado()).errorCode).toBe("sin_vinculo");
    expect(sinContacto.resend.count() + sinVinculo.resend.count()).toBe(0);
  });

  it("con Resend apagado no hay ninguna petición ni enlace nuevo", async () => {
    const s = await montar();
    await setResendEnabled(s.deps.resend, { workspaceId: s.workspaceId, enabled: false });
    expect(await s.llamar()).toBe("fallido");
    expect(await s.estado()).toMatchObject({ status: "fallido", errorCode: "resend_apagado" });
    expect(s.resend.count()).toBe(0);
    expect(await ownerDb().select().from(reportLink).where(eq(reportLink.reportId, s.informe.id))).toHaveLength(0);
  });

  it("un error transitorio se relanza y se puede reintentar; uno definitivo no", async () => {
    let n = 0;
    const transitorio = await montar({ resend: { [RUTA]: () => (++n < 4 ? { status: 503 } : { status: 200, body: JSON.stringify({ id: "ok" }) }) } });
    await expect(transitorio.llamar()).rejects.toMatchObject({ code: "no_disponible" });
    expect(await transitorio.estado()).toMatchObject({ status: "fallido", errorCode: "no_disponible" });
    expect(await transitorio.llamar()).toBe("enviado");
    const definitivo = await montar({ resend: { [RUTA]: { status: 422, body: "{}" } } });
    expect(await definitivo.llamar()).toBe("fallido");
    expect((await definitivo.estado()).errorCode).toBe("rechazado");
    expect(await definitivo.llamar()).toBe("fallido");
    expect(definitivo.resend.count()).toBe(2);
  });

  it("tras tres intentos no se vuelve a intentar", async () => {
    const s = await montar({ resend: { [RUTA]: { status: 422, body: "{}" } } });
    for (let i = 0; i < 3; i++) await s.llamar();
    expect(await s.llamar()).toBe("omitido");
    expect(s.resend.count()).toBe(3);
  });
});

describe("plantilla del correo", () => {
  it("escapa el HTML inyectado y aplana saltos de línea del asunto", () => {
    const e = buildReportEmail({ marca: 'Marca "x"\nBcc: a@b.c', informe: '<img src=x onerror="a()">\r\nBcc: z@y.x', periodo: { desde: "2026-11-01", hasta: "2026-11-30" }, enlace: "https://atalaya.ejemplo.com/informe/abc" });
    expect(e.subject).not.toMatch(/[\r\n]/);
    expect(e.html).not.toContain("<img");
    expect(e.html).toContain("&lt;img");
    expect(e.text).toContain("https://atalaya.ejemplo.com/informe/abc");
  });
});

describe("logo en el correo", () => {
  const PNG = `data:image/png;base64,${Buffer.from("png-falso").toString("base64")}`;
  const base = { marca: "Estudio", informe: "Mensual", periodo: { desde: "2026-11-01", hasta: "2026-11-30" }, enlace: "https://atalaya.ejemplo.com/informe/abc" };

  it("va adjunto en línea con cid y el HTML no lleva ninguna imagen externa", () => {
    const e = buildReportEmail({ ...base, logo: PNG });
    expect(e.html).toContain('src="cid:logo-marca"');
    expect(e.html).not.toMatch(/src="https?:/);
    expect(e.attachments).toEqual([{ filename: "logo.png", content: Buffer.from("png-falso").toString("base64"), contentType: "image/png", contentId: "logo-marca" }]);
  });

  it("sin logo, o con algo que no es un PNG o JPEG en data:, no hay imagen ni adjunto", () => {
    for (const logo of [null, undefined, "https://evil.test/logo.png", "data:image/svg+xml;base64,PHN2Zz4="]) {
      const e = buildReportEmail({ ...base, logo });
      expect(e.html).not.toContain("<img");
      expect(e.attachments).toBeUndefined();
    }
  });
});
