import { describe, expect, it } from "vitest";
import type { SourceReader } from "../connectors/source-reader";
import { closeDatabasesAfterAll } from "../db/test/helpers";
import type { JobContext } from "../worker/jobs";
import { buildJobContext, seedSpaceWithSite } from "../worker/test/helpers";
import type { SyncEnqueuePayload } from "./collect";
import { runDailyReads } from "./daily";

closeDatabasesAfterAll();

const lectorDe = (source: string): SourceReader<never> => ({ source, module: "analiticas", readDay: async () => [] });

describe("lectura diaria de un espacio", () => {
  it("encola por fuente conectada y activa el rango de relectura, escalonado, y deja el resto", async () => {
    const s = await seedSpaceWithSite();
    for (const [source, estado] of [["ga4", "active"], ["search_console", "active"], ["cloudflare", "error"], ["gtm", "active"]] as const) {
      const c = await s.data.connections.create({ siteId: s.site.id, source, credentials: "credencial-de-prueba" });
      await s.data.connections.setStatus(c.id, estado);
    }
    const base = buildJobContext();
    const contexto: JobContext = { ...base.contexto, readers: new Map([lectorDe("ga4"), lectorDe("search_console"), lectorDe("cloudflare"), lectorDe("gtm")].map((l) => [l.source, l])) };
    const encoladas: { carga: SyncEnqueuePayload; startAfter?: number }[] = [];
    const resultado = await runDailyReads(s.workspaceId, contexto, async (carga, opciones) => void encoladas.push({ carga, startAfter: opciones?.startAfter }), new Date("2026-12-10T10:00:00Z"));

    expect(resultado).toEqual({ webs: 1, bloques: 2, fallidas: 0 });
    const porFuente = new Map(encoladas.map((e) => [e.carga.source, e]));
    expect([...porFuente.keys()].sort()).toEqual(["ga4", "search_console"]);
    expect(porFuente.get("ga4")?.carga).toMatchObject({ kind: "diaria", rangeFrom: "2026-12-07", rangeTo: "2026-12-09" });
    expect(porFuente.get("search_console")?.carga).toMatchObject({ kind: "diaria", rangeFrom: "2026-12-04", rangeTo: "2026-12-07" });
    expect(encoladas.map((e) => e.startAfter).sort()).toEqual([0, 180]);
    const registros = await s.data.syncJobs.list({ siteId: s.site.id });
    expect(registros.map((r) => r.source).sort()).toEqual(["ga4", "search_console"]);
  });

  it("una fuente que falla al encolar no cancela a las demás", async () => {
    const s = await seedSpaceWithSite();
    for (const source of ["ga4", "cloudflare"]) {
      const c = await s.data.connections.create({ siteId: s.site.id, source, credentials: "credencial-de-prueba" });
      await s.data.connections.setStatus(c.id, "active");
    }
    const base = buildJobContext();
    const contexto: JobContext = { ...base.contexto, readers: new Map([lectorDe("ga4"), lectorDe("cloudflare")].map((l) => [l.source, l])) };
    const ok: string[] = [];
    const resultado = await runDailyReads(s.workspaceId, contexto, async (carga) => {
      if (carga.source === "ga4") throw new Error("cola caída");
      ok.push(carga.source);
    });
    expect(resultado).toMatchObject({ bloques: 1, fallidas: 1 });
    expect(ok).toEqual(["cloudflare"]);
  });

  it("con analíticas activo encola el comprobador de etiquetas y la auditoría de GTM si hay conexión y auditor", async () => {
    const s = await seedSpaceWithSite();
    await s.data.modules.setForWorkspace("analiticas", true);
    await s.data.modules.setForSite(s.site.id, "analiticas", true);
    const c = await s.data.connections.create({ siteId: s.site.id, source: "gtm", credentials: "x" });
    await s.data.connections.setStatus(c.id, "active");
    const base = buildJobContext();
    const auditor = { audit: async () => undefined };
    const encoladas: SyncEnqueuePayload[] = [];
    const conAuditor: JobContext = { ...base.contexto, readers: new Map(), gtmAuditor: auditor };
    const r = await runDailyReads(s.workspaceId, conAuditor, async (carga) => void encoladas.push(carga), new Date("2026-12-10T10:00:00Z"));
    expect(r).toMatchObject({ bloques: 2, fallidas: 0 });
    expect(encoladas.map((e) => e.source).sort()).toEqual(["auditoria_gtm", "etiquetas"]);
    const sinAuditor: SyncEnqueuePayload[] = [];
    await runDailyReads(s.workspaceId, { ...base.contexto, readers: new Map() }, async (carga) => void sinAuditor.push(carga), new Date("2026-12-10T10:00:00Z"));
    expect(sinAuditor.map((e) => e.source)).toEqual(["etiquetas"]);
  });
});
