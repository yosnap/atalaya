import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { loadEnv } from "../../env";
import { crearLogger } from "../../logger";
import { ResendError } from "./client";
import { getResendClient, getResendState, type ResendDeps } from "./account";
import { createMailpitClient, MAILPIT_DEFAULT_FROM, parseAddress, toMailpitMessage } from "./mailpit-client";

const CLAVE_A = Buffer.alloc(32, 7).toString("base64");
const ENTORNO = {
  DATABASE_URL: "postgres://usuario:clave@localhost:5460/atalaya",
  BETTER_AUTH_SECRET: "s".repeat(40),
  BETTER_AUTH_URL: "http://localhost:3060",
  ATALAYA_ADMIN_EMAIL: "admin@example.com",
  ATALAYA_MASTER_KEYS: `1:${CLAVE_A}`,
  ATALAYA_MASTER_KEY_ACTIVE: "1",
};
const CORREO = {
  to: "cliente@ejemplo.com",
  subject: "Informe de noviembre",
  text: "Hola",
  html: '<p><img src="cid:logo"></p>',
  attachments: [{ filename: "logo.png", content: "aGVsbG8=", contentType: "image/png" as const, contentId: "logo" }],
  idempotencyKey: "report-delivery-abc",
};

function logger() {
  const lineas: string[] = [];
  return { lineas, logger: crearLogger({ level: "debug", destino: new Writable({ write(c, _e, cb) { lineas.push(String(c)); cb(); } }) }) };
}

describe("selección del transporte de correo", () => {
  it("por defecto es Resend y Mailpit apunta a 8460", () => {
    const env = loadEnv(ENTORNO);
    expect(env.MAIL_TRANSPORT).toBe("resend");
    expect(env.MAILPIT_URL).toBe("http://localhost:8460");
  });

  it("admite mailpit en desarrollo y en pruebas", () => {
    expect(loadEnv({ ...ENTORNO, NODE_ENV: "development", MAIL_TRANSPORT: "mailpit" }).MAIL_TRANSPORT).toBe("mailpit");
    expect(loadEnv({ ...ENTORNO, NODE_ENV: "test", MAIL_TRANSPORT: "mailpit" }).MAIL_TRANSPORT).toBe("mailpit");
  });

  it("rechaza mailpit en producción al arrancar, nombrando la variable", () => {
    expect(() => loadEnv({ ...ENTORNO, NODE_ENV: "production", MAIL_TRANSPORT: "mailpit" })).toThrow(/MAIL_TRANSPORT/);
    expect(loadEnv({ ...ENTORNO, NODE_ENV: "production", MAIL_TRANSPORT: "resend" }).MAIL_TRANSPORT).toBe("resend");
  });

  it("rechaza un valor de transporte desconocido", () => {
    expect(() => loadEnv({ ...ENTORNO, MAIL_TRANSPORT: "smtp" })).toThrow(/MAIL_TRANSPORT/);
  });

  it("con mailpit el cliente sale por Mailpit sin cuenta ni clave y el estado queda activo", async () => {
    const llamadas: string[] = [];
    const fetchFalso = (async (url: string) => {
      llamadas.push(url);
      return new Response(JSON.stringify({ ID: "m1" }), { status: 200 });
    }) as unknown as typeof fetch;
    const deps = { mail: { transport: "mailpit", mailpitUrl: "http://localhost:8460/", fetch: fetchFalso }, respaldo: {}, logger: logger().logger } as unknown as ResendDeps;
    const cliente = await getResendClient(deps, "espacio-sin-cuenta");
    expect(await cliente.send(CORREO)).toEqual({ id: "m1" });
    expect(llamadas).toEqual(["http://localhost:8460/api/v1/send"]);
    expect(await getResendState(deps, "espacio-sin-cuenta")).toMatchObject({ enabled: true, usaEntorno: true, from: MAILPIT_DEFAULT_FROM });
  });
});

describe("mapeo del mensaje a Mailpit", () => {
  it("separa nombre y correo del remitente", () => {
    expect(parseAddress("Informes <informes@ejemplo.com>")).toEqual({ Name: "Informes", Email: "informes@ejemplo.com" });
    expect(parseAddress('"Atalaya, S.L." <a@b.com>')).toEqual({ Name: "Atalaya, S.L.", Email: "a@b.com" });
    expect(parseAddress("solo@ejemplo.com")).toEqual({ Name: "", Email: "solo@ejemplo.com" });
  });

  it("incluye el logo como adjunto en línea con su CID", () => {
    const m = toMailpitMessage(CORREO, "Informes <informes@ejemplo.com>");
    expect(m).toMatchObject({
      From: { Name: "Informes", Email: "informes@ejemplo.com" },
      To: [{ Email: "cliente@ejemplo.com" }],
      Subject: "Informe de noviembre",
      Text: "Hola",
      HTML: '<p><img src="cid:logo"></p>',
      Attachments: [{ Content: "aGVsbG8=", Filename: "logo.png", ContentType: "image/png", ContentID: "logo" }],
      Headers: { "X-Atalaya-Idempotency-Key": "report-delivery-abc" },
    });
  });

  it("sin html ni adjuntos no los envía", () => {
    const m = toMailpitMessage({ to: CORREO.to, subject: "a", text: "b", idempotencyKey: "k" }, "x@y.com");
    expect(m).not.toHaveProperty("HTML");
    expect(m).not.toHaveProperty("Attachments");
  });
});

describe("cliente de Mailpit", () => {
  it("publica en /api/v1/send, devuelve el ID y registra por el logger común sin el cuerpo", async () => {
    const l = logger();
    let cuerpo = "";
    const f = (async (_u: string, init: RequestInit) => {
      cuerpo = String(init.body);
      return new Response(JSON.stringify({ ID: "abc" }), { status: 200 });
    }) as unknown as typeof fetch;
    const cliente = createMailpitClient({ baseUrl: "http://localhost:8460", logger: l.logger, fetch: f });
    expect(await cliente.send(CORREO)).toEqual({ id: "abc" });
    expect(JSON.parse(cuerpo).Attachments[0].ContentID).toBe("logo");
    const registro = l.lineas.join("");
    expect(registro).toContain("mailpit.envio.ok");
    expect(registro).not.toContain("cliente@ejemplo.com");
    expect(registro).not.toContain("aGVsbG8=");
  });

  it.each([
    [400, "rechazado", false],
    [503, "no_disponible", true],
  ])("estado %i se traduce a ResendError %s", async (estado, codigo, transitorio) => {
    const f = (async () => new Response("{}", { status: estado })) as unknown as typeof fetch;
    const cliente = createMailpitClient({ baseUrl: "http://localhost:8460", logger: logger().logger, fetch: f });
    await expect(cliente.send(CORREO)).rejects.toMatchObject({ name: "ResendError", code: codigo, transient: transitorio });
  });

  it("un fallo de red es transitorio y la respuesta sin ID no es válida", async () => {
    const red = createMailpitClient({ baseUrl: "http://localhost:8460", logger: logger().logger, fetch: (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch });
    await expect(red.send(CORREO)).rejects.toBeInstanceOf(ResendError);
    await expect(red.send(CORREO)).rejects.toMatchObject({ transient: true });
    const vacio = createMailpitClient({ baseUrl: "http://localhost:8460", logger: logger().logger, fetch: (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch });
    await expect(vacio.send(CORREO)).rejects.toMatchObject({ code: "respuesta_no_valida" });
  });
});
