import { describe, expect, it } from "vitest";
import { ModuleDisabledError, type ConnectorRequest } from "../../connectors/connector";
import { createRecordingTransport } from "../../connectors/recording-transport";
import { forWorkspace } from "../../db";
import { seoAudit, seoIssue } from "../../db/schema/seo";
import { closeDatabasesAfterAll, ownerDb, workerDb } from "../../db/test/helpers";
import { crearLogger } from "../../logger";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { INSPECTION_DAILY_LIMIT, inspectIssueUrls } from "./inspection";
import { requestSeoBackfill, seoBackfillRanges } from "./backfill";
import { createSearchConsoleReader } from "./reader";
import { readSitemaps } from "./sitemaps";
import totales from "./fixtures/totales.json";

closeDatabasesAfterAll();

const AHORA = new Date("2026-12-01T10:00:00Z");
const SITIO = "sc-domain:ejemplo.com";
const SITEMAPS = "GET searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3Aejemplo.com/sitemaps";
const INSPECCION = "POST searchconsole.googleapis.com/v1/urlInspection/index:inspect";
const QUERY = "POST searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3Aejemplo.com/searchAnalytics/query";
const json = (cuerpo: object) => ({ status: 200, body: JSON.stringify(cuerpo) });

async function montar(modulos: { seo: boolean; analiticas: boolean }) {
  const s = await seedSpaceWithSite();
  for (const [modulo, activo] of Object.entries(modulos)) {
    if (!activo) continue;
    await s.data.modules.setForWorkspace(modulo as "seo", true);
    await s.data.modules.setForSite(s.site.id, modulo as "seo", true);
  }
  const cuenta = await s.data.providerAccounts.create({ provider: "google", label: "a@b.c", accountEmail: "a@b.c", scopesGranted: [], credentials: "{}" });
  const con = await s.data.connections.link({ siteId: s.site.id, source: "search_console", providerAccountId: cuenta.id, resourceId: SITIO, resourceLabel: "S", resourceMeta: {}, dayBasis: "gsc:PT" });
  const rec = createRecordingTransport({ [QUERY]: json(totales), [SITEMAPS]: json({ sitemap: [] }), [INSPECCION]: json({ inspectionResult: { indexStatusResult: { verdict: "PASS" } } }) });
  const logger = crearLogger({ level: "silent" });
  const deps = { db: workerDb(), getData: (w: string) => forWorkspace(workerDb(), w), transport: rec.transport, tokens: { getAuthorization: async () => "Bearer canario" }, logger, now: () => AHORA };
  const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
  const worker = forWorkspace(workerDb(), s.workspaceId);
  return { ...s, con, rec, deps, ids, worker };
}

describe("Search Console compartida con SEO", () => {
  it("con solo seo activo el lector lee y los datos siguen en analiticas", async () => {
    const m = await montar({ seo: true, analiticas: false });
    const lector = createSearchConsoleReader({ ...m.deps, topN: 5 });
    const filas = await lector.readDay({ ...m.ids, connectionId: m.con.id }, "2026-11-20");
    expect(m.rec.count(QUERY)).toBeGreaterThan(0);
    expect(filas.every((f) => f.module === "analiticas")).toBe(true);
    const r = await m.worker.metrics.replaceDay({ siteId: m.ids.siteId, module: "analiticas", source: "search_console", date: "2026-11-20", sharedWith: lector.sharedWith }, filas);
    expect(r.written).toBeGreaterThan(0);
    // Analíticas apagado: su vista sigue vacía y avisa; SEO lee la fuente compartida.
    const analiticas = await m.worker.metrics.query({ siteId: m.ids.siteId, module: "analiticas" });
    expect(analiticas).toMatchObject({ moduleActive: false, rows: [] });
    const seo = await m.worker.metrics.query({ siteId: m.ids.siteId, module: "seo", sharedSource: true, source: "search_console" });
    expect(seo.moduleActive).toBe(true);
    expect(seo.rows.length).toBe(r.written);
  });

  it("con los dos módulos apagados no sale ninguna petición ni se escribe", async () => {
    const m = await montar({ seo: false, analiticas: false });
    const lector = createSearchConsoleReader(m.deps);
    await expect(lector.readDay({ ...m.ids, connectionId: m.con.id }, "2026-11-20")).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(m.rec.count()).toBe(0);
    const r = await m.worker.metrics.replaceDay({ siteId: m.ids.siteId, module: "analiticas", source: "search_console", date: "2026-11-20", sharedWith: ["seo"] }, []);
    expect(r).toEqual({ written: 0, skipped: 0 });
    const seo = await m.worker.metrics.query({ siteId: m.ids.siteId, module: "seo", sharedSource: true, source: "search_console" });
    expect(seo).toMatchObject({ moduleActive: false, rows: [] });
  });

  it("la lectura compartida exige indicar la fuente", async () => {
    const m = await montar({ seo: true, analiticas: false });
    await expect(m.worker.metrics.query({ siteId: m.ids.siteId, module: "seo", sharedSource: true })).rejects.toThrow(/fuente/);
  });
});

describe("sitemaps", () => {
  it("guarda enviadas, indexadas, errores y avisos, y repetirlo no duplica", async () => {
    const m = await montar({ seo: true, analiticas: false });
    const cuerpo = { sitemap: [{ path: "https://ejemplo.com/sitemap.xml", errors: "1", warnings: "2", contents: [{ type: "web", submitted: "100", indexed: "80" }] }] };
    const rec = createRecordingTransport({ [SITEMAPS]: json(cuerpo) });
    const deps = { ...m.deps, transport: rec.transport };
    expect(await readSitemaps(deps, m.ids)).toEqual({ sitemaps: 1, written: 4 });
    expect(await readSitemaps(deps, m.ids)).toEqual({ sitemaps: 1, written: 4 });
    const lectura = await m.worker.metrics.query({ siteId: m.ids.siteId, module: "seo", source: "gsc_sitemaps" });
    expect(lectura.rows).toHaveLength(4);
    expect(lectura.rows.find((f) => f.metric === "urls_indexadas")?.value).toBe(80);
  });

  it("con seo apagado no sale ninguna petición", async () => {
    const m = await montar({ seo: false, analiticas: true });
    await expect(readSitemaps(m.deps, m.ids)).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(m.rec.count()).toBe(0);
  });
});

describe("inspección de URL", () => {
  async function abrirProblemas(m: Awaited<ReturnType<typeof montar>>, n: number) {
    const [auditoria] = await ownerDb().insert(seoAudit).values({ workspaceId: m.workspaceId, siteId: m.site.id, status: "terminada", maxPages: 50 }).returning({ id: seoAudit.id });
    const letras = "abcdefghijklmnopqrstuvwxyz234567";
    for (let i = 0; i < n; i++) {
      const sufijo = `${letras[Math.floor(i / 32) % 32]}${letras[i % 32]}`;
      await ownerDb().insert(seoIssue).values({
        workspaceId: m.workspaceId, siteId: m.site.id, publicId: `iss_${(sufijo + m.site.id.replace(/[^a-z2-7]/g, "a")).padEnd(20, "a").slice(0, 20)}`, fingerprint: `${m.site.id}-${i}`,
        checkCode: "no_title", severity: "alta", url: `https://ejemplo.com/p${String(i).padStart(4, "0")}`, firstSeenAuditId: auditoria!.id, lastSeenAuditId: auditoria!.id,
      });
    }
  }

  it("inspecciona solo URLs de problemas abiertos y guarda el veredicto", async () => {
    const m = await montar({ seo: true, analiticas: false });
    await abrirProblemas(m, 3);
    const r = await inspectIssueUrls(m.deps, m.ids);
    expect(r).toMatchObject({ inspected: 3, failed: 0, limitReached: false, usedToday: 3 });
    expect(m.rec.count(INSPECCION)).toBe(3);
    const cuerpo = JSON.parse((m.rec.calls[0] as ConnectorRequest).body!);
    expect(cuerpo.siteUrl).toBe(SITIO);
    const filas = await m.worker.metrics.query({ siteId: m.ids.siteId, module: "seo", source: "gsc_inspection", metric: "indexada" });
    expect(filas.rows).toHaveLength(3);
  });

  it("respeta el tope diario por propiedad entre ejecuciones", async () => {
    const m = await montar({ seo: true, analiticas: false });
    await abrirProblemas(m, 6);
    // Se parte de un día ya casi agotado.
    await m.worker.metrics.upsertMany([{ siteId: m.ids.siteId, module: "seo", source: "gsc_inspection", metric: "inspecciones_dia", dimensionKey: "", dimensionValue: "", date: "2026-12-01", value: INSPECTION_DAILY_LIMIT - 2 }]);
    const r = await inspectIssueUrls(m.deps, m.ids);
    expect(r).toMatchObject({ inspected: 2, limitReached: true, usedToday: INSPECTION_DAILY_LIMIT });
    expect(m.rec.count(INSPECCION)).toBe(2);
    const otra = await inspectIssueUrls(m.deps, m.ids);
    expect(otra.inspected).toBe(0);
    expect(m.rec.count(INSPECCION)).toBe(2);
  });

  it("guarda el estado por URL y atiende primero las pedidas desde el panel", async () => {
    const m = await montar({ seo: true, analiticas: false });
    await abrirProblemas(m, 3);
    await m.worker.seoIndexStatus.requestInspection(m.ids.siteId, "https://ejemplo.com/pedida", AHORA);
    const r = await inspectIssueUrls(m.deps, m.ids);
    expect(r.inspected).toBe(4);
    const primera = JSON.parse((m.rec.calls[0] as ConnectorRequest).body!);
    expect(primera.inspectionUrl).toBe("https://ejemplo.com/pedida");
    const estado = await m.worker.seoIndexStatus.list(m.ids.siteId);
    expect(estado).toHaveLength(4);
    expect(estado.every((f) => f.inspectedAt !== null && f.requestedAt === null && f.verdict !== null)).toBe(true);
    expect(await m.worker.seoIndexStatus.countRequested(m.ids.siteId)).toBe(0);
  });

  it("limita las peticiones por minuto esperando el hueco, sin saltarse el contador diario", async () => {
    const m = await montar({ seo: true, analiticas: false });
    await abrirProblemas(m, 3);
    let t = 1_000_000;
    const esperas: number[] = [];
    const r = await inspectIssueUrls(m.deps, m.ids, { porMinuto: 2, reloj: () => t, dormir: async (ms) => { esperas.push(ms); t += ms; } });
    expect(r).toMatchObject({ inspected: 3, usedToday: 3 });
    expect(esperas).toHaveLength(1);
    expect(esperas[0]).toBeGreaterThan(0);
  });

  it("una URL pedida que falla tres veces deja de gastar cuota y queda como fallida hasta que se pida otra vez", async () => {
    const m = await montar({ seo: true, analiticas: false });
    const roto = createRecordingTransport({ [INSPECCION]: json({}) });
    const deps = { ...m.deps, transport: roto.transport };
    const url = "https://ejemplo.com/rota";
    await m.worker.seoIndexStatus.requestInspection(m.ids.siteId, url, AHORA);
    for (let i = 1; i <= 3; i++) {
      const r = await inspectIssueUrls(deps, m.ids);
      expect(r).toMatchObject({ inspected: 0, failed: 1, usedToday: i });
    }
    const [fila] = await m.worker.seoIndexStatus.list(m.ids.siteId);
    expect(fila).toMatchObject({ url, attempts: 3, requestedAt: null });
    expect(fila!.lastError).toMatch(/veredicto/);
    expect(await m.worker.seoIndexStatus.countRequested(m.ids.siteId)).toBe(0);
    // Cuarta pasada: no hay nada que inspeccionar ni cuota que gastar.
    const cuarta = await inspectIssueUrls(deps, m.ids);
    expect(cuarta).toMatchObject({ inspected: 0, failed: 0, usedToday: 3 });
    expect(roto.count(INSPECCION)).toBe(3);
    // Volver a pedirla la desbloquea y reinicia los intentos.
    await m.worker.seoIndexStatus.requestInspection(m.ids.siteId, url, AHORA);
    expect(await m.worker.seoIndexStatus.list(m.ids.siteId)).toMatchObject([{ attempts: 0, lastError: null }]);
    expect(await m.worker.seoIndexStatus.countRequested(m.ids.siteId)).toBe(1);
  });

  it("si esperar el hueco del minuto no cabe en el tiempo del lote, lo que falta queda para la siguiente pasada", async () => {
    const m = await montar({ seo: true, analiticas: false });
    await abrirProblemas(m, 3);
    let t = 5_000_000;
    const esperas: number[] = [];
    const r = await inspectIssueUrls(m.deps, m.ids, { porMinuto: 2, presupuestoMs: 10_000, reloj: () => t, dormir: async (ms) => { esperas.push(ms); t += ms; } });
    expect(r).toMatchObject({ inspected: 2, postponed: true, usedToday: 2 });
    expect(esperas).toEqual([]);
    expect(m.rec.count(INSPECCION)).toBe(2);
  });

  it("el estado de indexación de un espacio no se lee desde otro", async () => {
    const a = await montar({ seo: true, analiticas: false });
    const b = await montar({ seo: true, analiticas: false });
    await a.worker.seoIndexStatus.requestInspection(a.ids.siteId, "https://ejemplo.com/a", AHORA);
    expect(await b.worker.seoIndexStatus.list(a.ids.siteId)).toEqual([]);
    expect(await b.worker.seoIndexStatus.countRequested(a.ids.siteId)).toBe(0);
    expect(await b.worker.seoIndexStatus.byUrls(a.ids.siteId, ["https://ejemplo.com/a"])).toEqual([]);
    await b.worker.seoIndexStatus.requestInspection(a.ids.siteId, "https://ejemplo.com/a", AHORA).catch(() => undefined);
    expect(await a.worker.seoIndexStatus.countRequested(a.ids.siteId)).toBe(1);
  });

  it("con seo apagado no sale ninguna petición", async () => {
    const m = await montar({ seo: false, analiticas: true });
    await abrirProblemas(m, 2);
    await expect(inspectIssueUrls(m.deps, m.ids)).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(m.rec.count()).toBe(0);
  });
});

describe("relleno de 16 meses", () => {
  it("parte el rango en solicitudes que caben en el tope y termina en el último día cerrado", () => {
    const rangos = seoBackfillRanges(AHORA);
    expect(rangos).toHaveLength(2);
    expect(rangos[0]!.rangeFrom).toBe("2025-08-01");
    expect(rangos[1]!.rangeTo).toBe("2026-11-27");
    expect(rangos[0]!.rangeTo < rangos[1]!.rangeFrom).toBe(true);
  });

  it("solo se pide con seo activo y con Search Console conectada", async () => {
    const apagado = await montar({ seo: false, analiticas: true });
    expect(await requestSeoBackfill(apagado.data, apagado.site.id, AHORA)).toBe(0);
    const activo = await montar({ seo: true, analiticas: false });
    expect(await requestSeoBackfill(activo.data, activo.site.id, AHORA)).toBe(2);
  });
});
