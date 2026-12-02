import { describe, expect, it, vi } from "vitest";
import { forWorkspace } from "../db";
import { closeDatabasesAfterAll, testKeyring, webDb } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import * as factory from "../connectors/ai/factory";
import { generarResumenDeInforme } from "./ai-summary-job";
import { createReport } from "./service";

closeDatabasesAfterAll();

describe("interruptor de IA por espacio", () => {
  it("apagado, no se crea el proveedor ni se hace ninguna petición", async () => {
    const s = await seedSpaceWithSite();
    const getData = (w: string) => forWorkspace(webDb(), w, testKeyring);
    const informe = await createReport({ getData }, { workspaceId: s.workspaceId, siteId: s.site.id, datos: { name: "Mensual", sections: ["analiticas"], aiSummary: true } });
    await getData(s.workspaceId).settings.setAiSummariesEnabled(false);
    const proveedor = vi.spyOn(factory, "createSummaryProvider");
    const red = vi.spyOn(globalThis, "fetch");
    await generarResumenDeInforme({ db: webDb(), getData }, { workspaceId: s.workspaceId, reportId: informe.id });
    expect(proveedor).not.toHaveBeenCalled();
    expect(red).not.toHaveBeenCalled();
    await getData(s.workspaceId).settings.setAiSummariesEnabled(true);
    await generarResumenDeInforme({ db: webDb(), getData }, { workspaceId: s.workspaceId, reportId: informe.id });
    expect(proveedor).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
});
