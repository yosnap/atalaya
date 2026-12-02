import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildChildEnv, createBrowserRunner } from "./browser-runner";

const dir = mkdtempSync(join(tmpdir(), "atalaya-hijo-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const hijo = (nombre: string, codigo: string) => {
  const ruta = join(dir, nombre);
  writeFileSync(ruta, codigo);
  return ruta;
};
const base = { resolveIp: async () => "203.0.113.7", isPrivileged: () => false };
const URL_OK = "https://ejemplo.test/";

describe("lanzador del navegador", () => {
  it("el entorno del hijo solo lleva la lista de permitidas, sin base de datos ni claves", () => {
    const entorno = buildChildEnv({ PATH: "/bin", HOME: "/h", DATABASE_URL: "postgres://x", DATABASE_URL_WORKER: "y", ATALAYA_MASTER_KEYS: "z", GOOGLE_CLIENT_SECRET: "s" });
    expect(Object.keys(entorno).sort()).toEqual(["HOME", "PATH"]);
    expect(JSON.stringify(entorno)).not.toMatch(/postgres|ATALAYA|GOOGLE/);
  });

  it("el hijo real no ve DATABASE_* ni ATALAYA_MASTER_KEYS", async () => {
    const ruta = hijo(
      "entorno.mjs",
      `process.stdout.write(JSON.stringify({ ok: false, code: Object.keys(process["env"]).some((k) => /DATABASE|ATALAYA|GOOGLE/.test(k)) ? "fuga" : "limpio" }))`,
    );
    const entorno = { PATH: process.env["PATH"], DATABASE_URL: "x", ATALAYA_MASTER_KEYS: "y" };
    const r = await createBrowserRunner({ ...base, childPath: ruta, env: entorno }).run(URL_OK);
    expect(r).toEqual({ ok: false, code: "limpio" });
  });

  it("le pasa solo la URL, la IP ya validada y la de la variante con o sin www.", async () => {
    const ruta = hijo(
      "eco.mjs",
      `let d = ""; process.stdin.on("data", (c) => (d += c)).on("end", () => { const e = JSON.parse(d); process.stdout.write(JSON.stringify({ ok: false, code: (Object.keys(e).sort().join("_") + "_" + e.ip.replaceAll(".", "x")).toLowerCase() })); });`,
    );
    const r = await createBrowserRunner({ ...base, childPath: ruta }).run(URL_OK);
    expect(r).toEqual({ ok: false, code: "ip_url_variantip_203x0x113x7" });
  });

  it("si la variante con o sin www. no resuelve, el hijo recibe solo la IP de la página", async () => {
    const ruta = hijo(
      "eco-sin-variante.mjs",
      `let d = ""; process.stdin.on("data", (c) => (d += c)).on("end", () => { process.stdout.write(JSON.stringify({ ok: false, code: Object.keys(JSON.parse(d)).sort().join("_").toLowerCase() })); });`,
    );
    const hosts: string[] = [];
    const resolveIp = async (host: string) => {
      hosts.push(host);
      if (host.startsWith("www.")) throw new Error("sin direcciones");
      return "203.0.113.7";
    };
    const r = await createBrowserRunner({ ...base, resolveIp, childPath: ruta }).run(URL_OK);
    expect(r).toEqual({ ok: false, code: "ip_url" });
    expect(hosts).toHaveLength(2);
  });

  it("se niega a lanzar con privilegios", async () => {
    const r = await createBrowserRunner({ ...base, isPrivileged: () => true, childPath: join(dir, "no-existe.mjs") }).run(URL_OK);
    expect(r).toEqual({ ok: false, code: "usuario_con_privilegios" });
  });

  it("una resolución fallida o privada no lanza el hijo", async () => {
    const r = await createBrowserRunner({ ...base, resolveIp: () => Promise.reject(new Error("privada")), childPath: join(dir, "no-existe.mjs") }).run(URL_OK);
    expect(r).toEqual({ ok: false, code: "resolucion_fallida" });
  });

  it("el plazo duro corta un hijo colgado", async () => {
    const ruta = hijo("cuelga.mjs", `setInterval(() => {}, 1000)`);
    const t = Date.now();
    const r = await createBrowserRunner({ ...base, childPath: ruta, timeoutMs: 800 }).run(URL_OK);
    expect(r).toEqual({ ok: false, code: "tiempo_agotado" });
    expect(Date.now() - t).toBeLessThan(5000);
  });

  it("salida inválida, enorme o caída del proceso son fallos con código", async () => {
    const mal = await createBrowserRunner({ ...base, childPath: hijo("mal.mjs", `process.stdout.write("hola")`) }).run(URL_OK);
    expect(mal).toEqual({ ok: false, code: "salida_invalida" });
    const grande = await createBrowserRunner({ ...base, childPath: hijo("grande.mjs", `process.stdout.write("x".repeat(200000))`) }).run(URL_OK);
    expect(grande).toEqual({ ok: false, code: "salida_demasiado_grande" });
    const caido = await createBrowserRunner({ ...base, childPath: hijo("caido.mjs", `process.exit(3)`) }).run(URL_OK);
    expect(caido).toEqual({ ok: false, code: "proceso_caido" });
  });

  it("serializa las visitas: una a la vez", async () => {
    const ruta = hijo("lento.mjs", `setTimeout(() => process.stdout.write(JSON.stringify({ ok: false, code: "hecho" })), 300)`);
    const runner = createBrowserRunner({ ...base, childPath: ruta });
    const t = Date.now();
    await Promise.all([runner.run(URL_OK), runner.run(URL_OK)]);
    expect(Date.now() - t).toBeGreaterThanOrEqual(550);
  });
});
