import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createPdfRunner } from "./pdf-runner";

const dir = mkdtempSync(join(tmpdir(), "atalaya-pdf-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const hijo = (nombre: string, codigo: string) => {
  const ruta = join(dir, nombre);
  writeFileSync(ruta, codigo);
  return ruta;
};
const ENTRADA = { html: "<p>hola</p>" };
const PDF_FALSO = Buffer.from("%PDF-1.4 falso").toString("base64");

describe("lanzador del PDF", () => {
  it("devuelve los bytes que genera el hijo", async () => {
    const ruta = hijo("ok.mjs", `process.stdout.write(JSON.stringify({ ok: true, pdfBase64: "${PDF_FALSO}", blockedRequests: 0 }) + "\\n")`);
    const r = await createPdfRunner({ childPath: ruta, isPrivileged: () => false }).run(ENTRADA);
    expect(r.ok && r.pdf.toString()).toBe("%PDF-1.4 falso");
  });

  it("el hijo no ve la base de datos, las claves maestras ni las credenciales", async () => {
    const ruta = hijo("entorno.mjs", `process.stdout.write(JSON.stringify({ ok: false, code: Object.keys(process["env"]).some((k) => /DATABASE|ATALAYA|GOOGLE|RESEND/.test(k)) ? "fuga" : "limpio" }) + "\\n")`);
    const origen = { PATH: process.env["PATH"], DATABASE_URL: "x", ATALAYA_MASTER_KEYS: "y", RESEND_API_KEY: "z" };
    expect(await createPdfRunner({ childPath: ruta, source: origen, isPrivileged: () => false }).run(ENTRADA)).toEqual({ ok: false, code: "limpio" });
  });

  it("corta al hijo que pasa del plazo", async () => {
    const ruta = hijo("lento.mjs", "setTimeout(() => {}, 60000)");
    const t0 = Date.now();
    expect(await createPdfRunner({ childPath: ruta, timeoutMs: 400, isPrivileged: () => false }).run(ENTRADA)).toEqual({ ok: false, code: "tiempo_agotado" });
    expect(Date.now() - t0).toBeLessThan(5000);
  });

  it("descarta una salida que pasa del límite de 10 MB", async () => {
    const ruta = hijo("grande.mjs", `process.stdout.write("a".repeat(15 * 1024 * 1024))`);
    expect(await createPdfRunner({ childPath: ruta, isPrivileged: () => false }).run(ENTRADA)).toEqual({ ok: false, code: "salida_demasiado_grande" });
  });

  it("trata como error una salida que no cumple el contrato y un hijo que cae", async () => {
    const mala = hijo("mala.mjs", `process.stdout.write("no es json\\n")`);
    expect(await createPdfRunner({ childPath: mala, isPrivileged: () => false }).run(ENTRADA)).toEqual({ ok: false, code: "salida_invalida" });
    const cae = hijo("cae.mjs", "process.exit(3)");
    expect(await createPdfRunner({ childPath: cae, isPrivileged: () => false }).run(ENTRADA)).toEqual({ ok: false, code: "proceso_caido" });
  });

  it("se niega a ejecutarse con privilegios", async () => {
    expect(await createPdfRunner({ childPath: hijo("x.mjs", ""), isPrivileged: () => true }).run(ENTRADA)).toEqual({ ok: false, code: "usuario_con_privilegios" });
  });
});
