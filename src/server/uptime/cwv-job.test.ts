import { describe, expect, it } from "vitest";
import type { ConnectorRequest, ConnectorTransport } from "../connectors/connector";
import { forWorkspace, listSitesWithWatchedUrls } from "../db";
import { closeDatabasesAfterAll, testKeyring, webDb, workerDb } from "../db/test/helpers";
import { saveGoogleAccount } from "../sources/google-public/account";
import { buildJobContext, seedSpaceWithSite } from "../worker/test/helpers";
import { CWV_MAX_INTENTOS_DIA, CWV_MAX_URLS } from "../../shared/disponibilidad";
import { runCwvUrls } from "./cwv-job";

closeDatabasesAfterAll();

const DIA = "2026-12-12";
const CLAVE = "AIza-sy-test-clave-cwv-9d1e";
const MEDIDA = JSON.stringify({ lighthouseResult: { categories: { performance: { score: 0.9 } }, audits: { "largest-contentful-paint": { numericValue: 1800 } } } });

/** Transporte que acepta la verificación de la clave y responde a PageSpeed con el estado indicado, contando las peticiones. */
function montarTransporte(estadoPageSpeed: () => number) {
  const paginas: ConnectorRequest[] = [];
  const transport: ConnectorTransport = async (p) => {
    if (p.url.includes("chromeuxreport")) return { status: 200, headers: {}, body: "{}" };
    paginas.push(p);
    const status = estadoPageSpeed();
    return { status, headers: {}, body: status === 200 ? MEDIDA : "{}" };
  };
  return { transport, paginas };
}

async function montar(urls: number, estado: () => number) {
  const s = await seedSpaceWithSite();
  await s.data.modules.setForWorkspace("seo", true);
  await s.data.modules.setForSite(s.site.id, "seo", true);
  const t = montarTransporte(estado);
  await saveGoogleAccount({ db: webDb(), getData: (w) => forWorkspace(webDb(), w, testKeyring), transport: t.transport }, { workspaceId: s.workspaceId, apiKey: CLAVE });
  for (let i = 0; i < urls; i++) await s.data.uptime.addWatched(s.site.id, `https://${s.site.domain}/p${i}`);
  const base = buildJobContext();
  const contexto = { ...base.contexto, transport: t.transport };
  const carga = { workspaceId: s.workspaceId, siteId: s.site.id, day: DIA };
  const pasada = (opciones?: Parameters<typeof runCwvUrls>[2]) => runCwvUrls(carga, contexto, opciones);
  const colaPendiente = async () => (await listSitesWithWatchedUrls(workerDb(), DIA)).some((p) => p.siteId === s.site.id);
  return { s, t, pasada, colaPendiente };
}

describe("Core Web Vitals por página: intentos y tope diario", () => {
  it("una URL que siempre falla no hace más de 3 peticiones al día y deja de encolarse", async () => {
    const m = await montar(1, () => 500);
    for (let i = 0; i < 6; i++) await m.pasada();
    expect(m.t.paginas).toHaveLength(CWV_MAX_INTENTOS_DIA);
    expect(await m.colaPendiente()).toBe(false);
    expect(await m.s.data.uptime.watchedPendingForDay(m.s.site.id, DIA)).toEqual([]);
  });

  it("mientras quedan intentos la web sigue encolada", async () => {
    const m = await montar(1, () => 500);
    await m.pasada();
    expect(await m.colaPendiente()).toBe(true);
  });

  it("un 404 de PageSpeed es un fallo permanente: no se reintenta ese día", async () => {
    const m = await montar(1, () => 404);
    await m.pasada();
    await m.pasada();
    expect(m.t.paginas).toHaveLength(1);
    expect(await m.colaPendiente()).toBe(false);
  });

  it("un 5xx sí se reintenta, no es permanente", async () => {
    const m = await montar(1, () => 503);
    await m.pasada();
    await m.pasada();
    expect(m.t.paginas).toHaveLength(2);
  });

  it("el total de peticiones de la web en el día no pasa de 25, aunque fallen todas", async () => {
    const m = await montar(CWV_MAX_URLS, () => 500);
    for (let i = 0; i < 6; i++) await m.pasada();
    expect(m.t.paginas.length).toBeLessThanOrEqual(CWV_MAX_URLS);
    expect(m.t.paginas).toHaveLength(CWV_MAX_URLS);
    expect(await m.colaPendiente()).toBe(false);
  });

  it("una lectura medida cierra la página del día y el fallo previo no la oculta", async () => {
    let n = 0;
    const m = await montar(1, () => (n++ === 0 ? 500 : 200));
    await m.pasada();
    expect(await m.s.data.uptime.latestReadings(m.s.site.id)).toEqual([]);
    await m.pasada();
    await m.pasada();
    expect(m.t.paginas).toHaveLength(2);
    expect(await m.s.data.uptime.latestReadings(m.s.site.id)).toHaveLength(1);
    expect(await m.colaPendiente()).toBe(false);
  });
});

describe("Core Web Vitals por página: presupuesto de tiempo", () => {
  it("al agotar el presupuesto deja de pedir y el resto queda para la siguiente pasada", async () => {
    const m = await montar(3, () => 200);
    let ahora = 0;
    // Cada lectura del reloj avanza 100 ms: con 250 ms de presupuesto solo caben dos páginas.
    const r = await m.pasada({ presupuestoMs: 250, reloj: () => (ahora += 100) });
    expect(r.medidas).toBe(2);
    expect(r.pendientes).toBe(1);
    expect(m.t.paginas).toHaveLength(2);
    expect(await m.colaPendiente()).toBe(true);
    const siguiente = await m.pasada();
    expect(siguiente.medidas).toBe(1);
    expect(await m.colaPendiente()).toBe(false);
  });
});
