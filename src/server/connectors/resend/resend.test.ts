import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { forWorkspace } from "../../db";
import { closeDatabasesAfterAll, testKeyring, webDb } from "../../db/test/helpers";
import { crearLogger } from "../../logger";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { ConnectorInactiveError } from "../connector";
import { createRecordingTransport } from "../recording-transport";
import { EndpointNotAllowedError } from "../read-endpoints";
import { getResendClient, getResendState, saveResendAccount, setResendEnabled } from "./account";
import { escapeHtml, ResendError, textToHtml } from "./client";

closeDatabasesAfterAll();

const CLAVE = "re_canarioResend1234567890abcdef";
const RUTA = "POST api.resend.com/emails";
const CORREO = { to: "cliente@ejemplo.com", subject: "Informe de noviembre", text: "Hola\n\nAquí tienes el informe.", idempotencyKey: "report-delivery-abc" };

async function montar(fixtures: Parameters<typeof createRecordingTransport>[0] = {}, respaldo?: { RESEND_API_KEY?: string; RESEND_FROM?: string }) {
  const s = await seedSpaceWithSite();
  const rec = createRecordingTransport(fixtures);
  const lineas: string[] = [];
  const logger = crearLogger({ level: "debug", destino: new Writable({ write(c, _e, cb) { lineas.push(String(c)); cb(); } }) });
  const esperas: number[] = [];
  const deps = {
    db: webDb(),
    getData: (w: string) => forWorkspace(webDb(), w, testKeyring),
    transport: rec.transport,
    logger,
    respaldo: respaldo ?? {},
    sleep: async (ms: number) => void esperas.push(ms),
  };
  return { ...s, rec, deps, lineas, esperas };
}

describe("conector de Resend", () => {
  it("envía con la clave de la cuenta, la idempotencia y sin filtrar la clave", async () => {
    const s = await montar({ [RUTA]: { status: 200, body: JSON.stringify({ id: "msg_1" }) } });
    await saveResendAccount(s.deps, { workspaceId: s.workspaceId, key: CLAVE, from: "Informes <informes@ejemplo.com>" });
    const cliente = await getResendClient(s.deps, s.workspaceId);
    expect(await cliente.send({ ...CORREO, html: textToHtml(CORREO.text) })).toEqual({ id: "msg_1" });
    const llamada = s.rec.calls[0]!;
    expect(llamada.headers).toMatchObject({ authorization: `Bearer ${CLAVE}`, "idempotency-key": "report-delivery-abc" });
    expect(JSON.parse(llamada.body!)).toMatchObject({ from: "Informes <informes@ejemplo.com>", to: ["cliente@ejemplo.com"] });
    expect(s.lineas.join("")).not.toContain(CLAVE);
    expect(JSON.stringify(await getResendState(s.deps, s.workspaceId))).not.toContain(CLAVE);
  });

  it("apagado, sin cuenta ni entorno, o fuera de lista, no hace ninguna petición", async () => {
    const s = await montar({ [RUTA]: { body: JSON.stringify({ id: "x" }) } });
    await expect(getResendClient(s.deps, s.workspaceId)).rejects.toBeInstanceOf(ConnectorInactiveError);
    await saveResendAccount(s.deps, { workspaceId: s.workspaceId, key: CLAVE, from: "i@ejemplo.com" });
    const cliente = await getResendClient(s.deps, s.workspaceId);
    await setResendEnabled(s.deps, { workspaceId: s.workspaceId, enabled: false });
    await expect(cliente.send(CORREO)).rejects.toBeInstanceOf(ConnectorInactiveError);
    await expect(getResendClient(s.deps, s.workspaceId)).rejects.toBeInstanceOf(ConnectorInactiveError);
    expect(s.rec.count()).toBe(0);
  });

  it("sin cuenta usa la clave del entorno", async () => {
    const s = await montar({ [RUTA]: { body: JSON.stringify({ id: "msg_env" }) } }, { RESEND_API_KEY: CLAVE, RESEND_FROM: "i@ejemplo.com" });
    expect(await getResendState(s.deps, s.workspaceId)).toMatchObject({ configurada: false, usaEntorno: true, enabled: true });
    const cliente = await getResendClient(s.deps, s.workspaceId);
    expect(await cliente.send(CORREO)).toEqual({ id: "msg_env" });
    expect(s.rec.calls[0]!.headers).toMatchObject({ authorization: `Bearer ${CLAVE}` });
  });

  it("reintenta 429 y 5xx con la misma idempotencia y se rinde con un error transitorio", async () => {
    let n = 0;
    const s = await montar({ [RUTA]: () => (++n < 3 ? { status: n === 1 ? 429 : 503, headers: { "retry-after": "2" } } : { status: 200, body: JSON.stringify({ id: "ok" }) }) });
    await saveResendAccount(s.deps, { workspaceId: s.workspaceId, key: CLAVE, from: "i@ejemplo.com" });
    const cliente = await getResendClient(s.deps, s.workspaceId);
    expect(await cliente.send(CORREO)).toEqual({ id: "ok" });
    expect(s.rec.count()).toBe(3);
    expect(new Set(s.rec.calls.map((c) => c.headers!["idempotency-key"])).size).toBe(1);
    expect(s.esperas[0]).toBe(2000);

    const caido = await montar({ [RUTA]: { status: 500 } });
    await saveResendAccount(caido.deps, { workspaceId: caido.workspaceId, key: CLAVE, from: "i@ejemplo.com" });
    const error = await (await getResendClient(caido.deps, caido.workspaceId)).send(CORREO).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ResendError);
    expect(error).toMatchObject({ code: "no_disponible", transient: true });
    expect(caido.rec.count()).toBe(3);
  });

  it.each([[401, "clave_invalida"], [403, "clave_invalida"], [422, "rechazado"], [400, "rechazado"]])("el %i es definitivo y no se reintenta", async (estado, codigo) => {
    const s = await montar({ [RUTA]: { status: estado, body: JSON.stringify({ message: `rechazo con ${CLAVE}` }) } });
    await saveResendAccount(s.deps, { workspaceId: s.workspaceId, key: CLAVE, from: "i@ejemplo.com" });
    const error = (await (await getResendClient(s.deps, s.workspaceId)).send(CORREO).catch((e: unknown) => e)) as ResendError;
    expect(error).toMatchObject({ code: codigo, transient: false });
    expect(error.message).not.toContain(CLAVE);
    expect(s.rec.count()).toBe(1);
    expect(s.lineas.join("")).not.toContain(CLAVE);
  });

  it("un 200 sin identificador no se da por bueno ni se reintenta", async () => {
    const s = await montar({ [RUTA]: { status: 200, body: "{}" } });
    await saveResendAccount(s.deps, { workspaceId: s.workspaceId, key: CLAVE, from: "i@ejemplo.com" });
    await expect((await getResendClient(s.deps, s.workspaceId)).send(CORREO)).rejects.toMatchObject({ code: "respuesta_no_valida" });
    expect(s.rec.count()).toBe(1);
  });

  it("valida la entrada: sin idempotencia, asunto con salto de línea o destinatario inválido no salen", async () => {
    const s = await montar({ [RUTA]: { body: JSON.stringify({ id: "x" }) } });
    await saveResendAccount(s.deps, { workspaceId: s.workspaceId, key: CLAVE, from: "i@ejemplo.com" });
    const cliente = await getResendClient(s.deps, s.workspaceId);
    await expect(cliente.send({ ...CORREO, idempotencyKey: "" })).rejects.toThrow();
    await expect(cliente.send({ ...CORREO, subject: "a\nBcc: x@y.com" })).rejects.toThrow();
    await expect(cliente.send({ ...CORREO, to: "no-es-correo" })).rejects.toThrow();
    expect(s.rec.count()).toBe(0);
  });

  it("solo sale POST /emails en api.resend.com", async () => {
    const s = await montar();
    const cuenta = await montar();
    await saveResendAccount(cuenta.deps, { workspaceId: cuenta.workspaceId, key: CLAVE, from: "i@ejemplo.com" });
    const { withReadAllowlist } = await import("../read-endpoints");
    const t = withReadAllowlist(s.rec.transport);
    await expect(t({ url: "https://api.resend.com/domains", method: "POST" })).rejects.toBeInstanceOf(EndpointNotAllowedError);
    await expect(t({ url: "https://api.resend.com/emails", method: "GET" })).rejects.toBeInstanceOf(EndpointNotAllowedError);
    await expect(t({ url: "https://otro.com/emails", method: "POST" })).rejects.toBeInstanceOf(EndpointNotAllowedError);
    expect(s.rec.count()).toBe(0);
  });

  it("escapa el HTML del texto de fuera", () => {
    expect(escapeHtml(`<img src=x onerror="a()"> & 'b'`)).toBe("&lt;img src=x onerror=&quot;a()&quot;&gt; &amp; &#39;b&#39;");
    expect(textToHtml("<b>uno</b>\ndos\n\ntres")).toBe("<p>&lt;b&gt;uno&lt;/b&gt;<br>dos</p><p>tres</p>");
  });
});
