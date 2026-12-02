import { describe, expect, it } from "vitest";
import { ModuleDisabledError } from "../../connectors/connector";
import { createRecordingTransport } from "../../connectors/recording-transport";
import { forWorkspace } from "../../db";
import { closeDatabasesAfterAll, workerDb } from "../../db/test/helpers";
import { crearLogger } from "../../logger";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { GOOGLE_PUBLIC_KEY_MISSING_NOTICE } from "../google-public/requester";
import { runPageSpeed } from "../pagespeed/run";
import { readCrux } from "./reader";
import recordOk from "./fixtures/record-ok.json";
import recordSinInp from "./fixtures/record-sin-inp.json";
import noEncontrado from "./fixtures/no-encontrado.json";
import pagespeed from "../pagespeed/fixtures/run-pagespeed.json";

closeDatabasesAfterAll();

const CLAVE = "AIzaCanarioPrueba0123456789abcdefghijk";
const CRUX = "POST chromeuxreport.googleapis.com/v1/records:queryRecord";
const PSI = "GET pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed";
const AHORA = new Date("2026-12-01T10:00:00Z");

async function montar(opciones: { seo?: boolean; apiKey?: string | undefined } = {}) {
  const s = await seedSpaceWithSite();
  if (opciones.seo !== false) {
    await s.data.modules.setForWorkspace("seo", true);
    await s.data.modules.setForSite(s.site.id, "seo", true);
  }
  const lineas: string[] = [];
  const logger = crearLogger({ level: "info", destino: { write: (l: string) => void lineas.push(l) } });
  const rec = createRecordingTransport({});
  const apiKey = "apiKey" in opciones ? opciones.apiKey : CLAVE;
  const deps = { db: workerDb(), getData: (w: string) => forWorkspace(workerDb(), w), transport: rec.transport, apiKey, logger, now: () => AHORA };
  const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
  return { ...s, rec, deps, ids, lineas, worker: forWorkspace(workerDb(), s.workspaceId) };
}

const ok = (cuerpo: object) => ({ status: 200, body: JSON.stringify(cuerpo) });

describe("CrUX", () => {
  it("guarda p75 de LCP, INP y CLS por dispositivo; lo que falta no se rellena con cero", async () => {
    const m = await montar();
    const rec = createRecordingTransport({ [CRUX]: (p) => ok(JSON.parse(p.body!).formFactor === "PHONE" ? recordOk : recordSinInp) });
    const r = await readCrux({ ...m.deps, transport: rec.transport }, m.ids);
    expect(r).toMatchObject({ status: "ok", written: 5, withoutData: [] });
    const filas = (await m.worker.metrics.query({ siteId: m.ids.siteId, module: "seo", source: "crux" })).rows;
    expect(filas.find((f) => f.metric === "cls_p75" && f.dimensionValue === "movil")?.value).toBe(0.08);
    expect(filas.some((f) => f.metric === "inp_p75" && f.dimensionValue === "escritorio")).toBe(false);
    // Repetir el mismo día no duplica.
    await readCrux({ ...m.deps, transport: rec.transport }, m.ids);
    expect((await m.worker.metrics.query({ siteId: m.ids.siteId, module: "seo", source: "crux" })).rows).toHaveLength(5);
  });

  it("un origen sin datos suficientes queda como sin datos y no escribe ceros", async () => {
    const m = await montar();
    const rec = createRecordingTransport({ [CRUX]: { status: 404, body: JSON.stringify(noEncontrado) } });
    const r = await readCrux({ ...m.deps, transport: rec.transport }, m.ids);
    expect(r).toMatchObject({ status: "ok", written: 0, withoutData: ["movil", "escritorio"] });
    expect((await m.worker.metrics.query({ siteId: m.ids.siteId, module: "seo", source: "crux" })).rows).toEqual([]);
  });

  it("sin clave avisa y no sale ninguna petición", async () => {
    const m = await montar({ apiKey: undefined });
    const r = await readCrux(m.deps, m.ids);
    expect(r).toMatchObject({ status: "sin_clave", notice: GOOGLE_PUBLIC_KEY_MISSING_NOTICE, written: 0 });
    expect(m.rec.count()).toBe(0);
  });

  it("con seo apagado no sale ninguna petición", async () => {
    const m = await montar({ seo: false });
    await expect(readCrux(m.deps, m.ids)).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(m.rec.count()).toBe(0);
  });

  it("la clave viaja en la consulta de la petición y nunca aparece en los registros", async () => {
    const m = await montar();
    const rec = createRecordingTransport({ [CRUX]: ok(recordOk) });
    await readCrux({ ...m.deps, transport: rec.transport }, m.ids);
    expect(rec.calls.every((c) => c.url.includes(`key=${CLAVE}`))).toBe(true);
    expect(m.lineas.join("\n")).not.toContain(CLAVE);
  });
});

describe("PageSpeed", () => {
  it("mide la portada y las 5 páginas con más clics y guarda datos de laboratorio aparte de CrUX", async () => {
    const m = await montar();
    await m.data.modules.setForWorkspace("analiticas", true);
    await m.data.modules.setForSite(m.site.id, "analiticas", true);
    await m.worker.metrics.upsertMany(
      Array.from({ length: 7 }, (_, i) => ({ siteId: m.ids.siteId, module: "analiticas" as const, source: "search_console", metric: "clics", dimensionKey: "pagina", dimensionValue: `https://${m.site.domain}/p${i}`, date: "2026-11-25", value: 10 + i })),
    );
    const rec = createRecordingTransport({ [PSI]: ok(pagespeed) });
    const r = await runPageSpeed({ ...m.deps, transport: rec.transport }, m.ids);
    expect(r.status).toBe("ok");
    expect(r.measured).toHaveLength(6);
    expect(r.measured[0]).toBe(`https://${m.site.domain}/`);
    expect(r.measured).toContain(`https://${m.site.domain}/p6`);
    expect(r.measured).not.toContain(`https://${m.site.domain}/p0`);
    expect(rec.count(PSI)).toBe(6);
    const filas = (await m.worker.metrics.query({ siteId: m.ids.siteId, module: "seo", source: "pagespeed" })).rows;
    expect(filas.find((f) => f.metric === "lab_rendimiento")?.value).toBe(87);
    expect(filas.every((f) => f.metric.startsWith("lab_"))).toBe(true);
  });

  it("una URL que falla se anota y no corta las demás", async () => {
    const m = await montar();
    const rec = createRecordingTransport({ [PSI]: (p) => (p.url.includes("mala") ? { status: 500, body: "" } : ok(pagespeed)) });
    const r = await runPageSpeed({ ...m.deps, transport: rec.transport }, m.ids, ["https://a.es/", "https://a.es/mala", "https://a.es/c"]);
    expect(r.measured).toEqual(["https://a.es/", "https://a.es/c"]);
    expect(r.failed).toEqual(["https://a.es/mala"]);
  });

  it("sin clave avisa; con seo apagado no sale nada", async () => {
    const sinClave = await montar({ apiKey: undefined });
    expect(await runPageSpeed(sinClave.deps, sinClave.ids)).toMatchObject({ status: "sin_clave", notice: GOOGLE_PUBLIC_KEY_MISSING_NOTICE });
    expect(sinClave.rec.count()).toBe(0);
    const apagado = await montar({ seo: false });
    await expect(runPageSpeed(apagado.deps, apagado.ids)).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(apagado.rec.count()).toBe(0);
  });
});
