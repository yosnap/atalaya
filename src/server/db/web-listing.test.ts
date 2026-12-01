import { describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, createWorkspace, uniqueDomain, workerDb } from "./test/helpers";
import { forWorkspace } from "./workspace-data";

closeDatabasesAfterAll();

describe("datos para el listado de webs", () => {
  it("lista solo los módulos activos de cada web", async () => {
    const espacio = await createWorkspace();
    const a = await espacio.sites.create({ name: "A", domain: uniqueDomain() });
    const b = await espacio.sites.create({ name: "B", domain: uniqueDomain() });
    await espacio.modules.setForWorkspace("seo", true);
    await espacio.modules.setForWorkspace("analiticas", false);
    await espacio.modules.setForSite(a.id, "seo", true);
    await espacio.modules.setForSite(a.id, "analiticas", true);
    await espacio.modules.setForSite(b.id, "seo", false);

    const activos = await espacio.modules.listActiveBySite();

    expect(activos.get(a.id)).toEqual(["seo"]);
    expect(activos.has(b.id)).toBe(false);
  });

  it("no mezcla los módulos de otro espacio", async () => {
    const uno = await createWorkspace();
    const otro = await createWorkspace();
    const web = await uno.sites.create({ name: "Uno", domain: uniqueDomain() });
    await uno.modules.setForWorkspace("seo", true);
    await uno.modules.setForSite(web.id, "seo", true);

    expect((await otro.modules.listActiveBySite()).size).toBe(0);
  });

  it("da la última lectura solo de módulos que siguen activos", async () => {
    const espacio = await createWorkspace();
    const web = await espacio.sites.create({ name: "Web", domain: uniqueDomain() });
    const sinLecturas = await espacio.sites.create({ name: "Vacía", domain: uniqueDomain() });
    await espacio.modules.setForWorkspace("seo", true);
    await espacio.modules.setForSite(web.id, "seo", true);
    const trabajador = forWorkspace(workerDb(), espacio.workspaceId);
    await trabajador.metrics.upsertMany([
      { siteId: web.id, module: "seo", source: "search_console", metric: "clicks", date: "2026-11-30", value: 3 },
    ]);

    const lecturas = await espacio.metrics.lastLoadedBySite();
    expect(lecturas.get(web.id)).toBeInstanceOf(Date);
    expect(lecturas.has(sinLecturas.id)).toBe(false);

    await espacio.modules.setForSite(web.id, "seo", false);
    expect((await espacio.metrics.lastLoadedBySite()).has(web.id)).toBe(false);
  });
});
