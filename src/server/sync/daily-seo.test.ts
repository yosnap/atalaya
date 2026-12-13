import { describe, expect, it } from "vitest";
import { closeDatabasesAfterAll } from "../db/test/helpers";
import { listActiveSeoAudits } from "../db";
import { buildJobContext, seedSpaceWithSite } from "../worker/test/helpers";
import type { SyncEnqueuePayload } from "./collect";
import { runDailyReads } from "./daily";

closeDatabasesAfterAll();

describe("lectura diaria del módulo SEO", () => {
  it("con SEO apagado no programa nada de SEO", async () => {
    const s = await seedSpaceWithSite();
    const base = buildJobContext();
    const encoladas: SyncEnqueuePayload[] = [];
    await runDailyReads(s.workspaceId, base.contexto, async (carga) => void encoladas.push(carga), new Date("2026-12-10T10:00:00Z"));
    expect(encoladas.filter((e) => e.source === "crux" || e.source === "seo_posiciones")).toEqual([]);
  });

  it("con SEO activo encola CrUX y, solo con palabras activas, las posiciones; y lanza Search Console de SEO", async () => {
    const s = await seedSpaceWithSite();
    await s.data.modules.setForWorkspace("seo", true);
    await s.data.modules.setForSite(s.site.id, "seo", true);
    const base = buildJobContext();
    const searchConsole: { workspaceId: string; siteId: string; day: string }[] = [];
    const contexto = { ...base.contexto, seo: { enqueueSearchConsole: async (c: { workspaceId: string; siteId: string; day: string }) => void searchConsole.push(c) } };
    const encoladas: SyncEnqueuePayload[] = [];
    const ahora = new Date("2026-12-10T10:00:00Z");
    await runDailyReads(s.workspaceId, contexto, async (carga) => void encoladas.push(carga), ahora);
    expect(encoladas.map((e) => e.source)).toContain("crux");
    expect(encoladas.map((e) => e.source)).not.toContain("seo_posiciones");
    expect(searchConsole).toEqual([{ workspaceId: s.workspaceId, siteId: s.site.id, day: "2026-12-10" }]);

    await s.data.seo.addKeyword(s.site.id, "reformas valencia");
    const segunda: SyncEnqueuePayload[] = [];
    await runDailyReads(s.workspaceId, contexto, async (carga) => void segunda.push(carga), ahora);
    expect(segunda.map((e) => e.source)).toContain("seo_posiciones");
  });

  it("en modo mensual solicita una sola auditoría por mes y no duplica si ya hay una en curso", async () => {
    const s = await seedSpaceWithSite();
    await s.data.modules.setForWorkspace("seo", true);
    await s.data.modules.setForSite(s.site.id, "seo", true);
    await s.data.seo.setSiteSetting(s.site.id, { auditMode: "mensual", auditMaxPages: 100, auditJavascript: false });
    const base = buildJobContext();
    const ahora = new Date("2026-12-10T10:00:00Z");
    await runDailyReads(s.workspaceId, base.contexto, async () => undefined, ahora);
    await runDailyReads(s.workspaceId, base.contexto, async () => undefined, ahora);
    const auditorias = await s.data.seo.listAudits(s.site.id, 10);
    expect(auditorias).toHaveLength(1);
    const activas = await listActiveSeoAudits(base.contexto.db);
    expect(activas.filter((a) => a.siteId === s.site.id)).toHaveLength(1);
  });

  it("competidores y backlinks se encolan cada día mientras falte la lectura del periodo, no solo el lunes o el día 1", async () => {
    const s = await seedSpaceWithSite();
    await s.data.modules.setForWorkspace("seo", true);
    await s.data.modules.setForSite(s.site.id, "seo", true);
    const { competidor } = await s.data.seoCompetitors.add(s.site.id, "rival.es");
    const base = buildJobContext();
    const jueves = new Date("2026-12-10T10:00:00Z");
    const primera: SyncEnqueuePayload[] = [];
    await runDailyReads(s.workspaceId, base.contexto, async (carga) => void primera.push(carga), jueves);
    expect(primera.map((e) => e.source)).toEqual(expect.arrayContaining(["seo_competidores", "seo_backlinks"]));

    // Con la lectura de la semana y del mes guardada ya no se vuelve a encolar.
    const escritura = base.contexto.getData(s.workspaceId);
    await escritura.seoCompetitors.replaceWeek(s.site.id, competidor.id, "2026-12-07", []);
    await escritura.seoBacklinks.replaceMonth(s.site.id, "2026-12-01", "tienda.es", { backlinks: 1, referringDomains: 1, referringPages: null, brokenBacklinks: null, rank: null }, []);
    const segunda: SyncEnqueuePayload[] = [];
    await runDailyReads(s.workspaceId, base.contexto, async (carga) => void segunda.push(carga), jueves);
    expect(segunda.map((e) => e.source)).not.toContain("seo_competidores");
    expect(segunda.map((e) => e.source)).not.toContain("seo_backlinks");
  });

  it("en modo a demanda no solicita auditorías", async () => {
    const s = await seedSpaceWithSite();
    await s.data.modules.setForWorkspace("seo", true);
    await s.data.modules.setForSite(s.site.id, "seo", true);
    const base = buildJobContext();
    await runDailyReads(s.workspaceId, base.contexto, async () => undefined, new Date("2026-12-10T10:00:00Z"));
    expect(await s.data.seo.listAudits(s.site.id, 10)).toEqual([]);
  });

  it("el día de las tareas es el de Madrid, no el de UTC", async () => {
    const s = await seedSpaceWithSite();
    await s.data.modules.setForWorkspace("seo", true);
    await s.data.modules.setForSite(s.site.id, "seo", true);
    const base = buildJobContext();
    const searchConsole: { day: string }[] = [];
    const contexto = { ...base.contexto, seo: { enqueueSearchConsole: async (c: { day: string }) => void searchConsole.push(c) } };
    // 23:30 UTC del 9 de diciembre ya es 00:30 del 10 en Madrid.
    await runDailyReads(s.workspaceId, contexto, async () => undefined, new Date("2026-12-09T23:30:00Z"));
    expect(searchConsole.map((c) => c.day)).toEqual(["2026-12-10"]);
  });
});
