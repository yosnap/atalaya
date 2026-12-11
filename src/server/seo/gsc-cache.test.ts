import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { gscReportCache } from "../db/schema";
import { closeDatabasesAfterAll, ownerDb, webDb, workerDb } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { claveCache, GSC_CACHE_MAX_POR_WEB, GSC_CACHE_TTL_MS, leerConCache, podarCacheGsc, type LecturaCruda } from "./gsc-cache";

closeDatabasesAfterAll();

const lectura = (clics: number): LecturaCruda => ({ filas: [{ keys: ["a"], clicks: clics, impressions: 10, position: 3 }], truncado: false });
const periodo = { from: "2026-11-01", to: "2026-11-28" };

describe("caché de lecturas de Search Console", () => {
  it("la clave no depende de filtros, orden ni página", () => {
    expect(claveCache(periodo, ["query"])).toBe(claveCache(periodo, ["query"]));
    expect(claveCache(periodo, [])).toContain("total");
  });

  it("reutiliza la lectura vigente y vuelve a leer cuando caduca", async () => {
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    const clave = claveCache(periodo, ["query"]);
    let llamadas = 0;
    const leer = async () => lectura(++llamadas);
    const t0 = new Date("2026-12-10T10:00:00Z");
    await leerConCache(webDb(), ids, clave, leer, () => t0);
    const segunda = await leerConCache(webDb(), ids, clave, leer, () => new Date(t0.getTime() + GSC_CACHE_TTL_MS - 1000));
    expect(llamadas).toBe(1);
    expect(segunda.filas[0]?.clicks).toBe(1);
    await leerConCache(webDb(), ids, clave, leer, () => new Date(t0.getTime() + GSC_CACHE_TTL_MS + 1000));
    expect(llamadas).toBe(2);
  });

  it("peticiones simultáneas comparten un solo vuelo a Google", async () => {
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    let llamadas = 0;
    const leer = async () => {
      llamadas += 1;
      await new Promise((r) => setTimeout(r, 50));
      return lectura(1);
    };
    await Promise.all([1, 2, 3].map(() => leerConCache(webDb(), ids, "vuelo", leer)));
    expect(llamadas).toBe(1);
  });

  it("el tope por web sobrescribe la entrada más antigua sin borrar y no mezcla webs", async () => {
    const s = await seedSpaceWithSite();
    const otra = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    const t0 = new Date("2026-12-10T10:00:00Z");
    for (let i = 0; i < GSC_CACHE_MAX_POR_WEB + 3; i++) {
      await leerConCache(webDb(), ids, `k${i}`, async () => lectura(i), () => new Date(t0.getTime() + i * 1000));
    }
    const filas = await ownerDb().select().from(gscReportCache).where(eq(gscReportCache.siteId, s.site.id));
    expect(filas).toHaveLength(GSC_CACHE_MAX_POR_WEB);
    expect(filas.some((f) => f.cacheKey === "k0")).toBe(false);
    expect(await ownerDb().select().from(gscReportCache).where(eq(gscReportCache.siteId, otra.site.id))).toHaveLength(0);
  });

  it("el trabajador poda lo caducado y el rol web no puede borrar", async () => {
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    const t0 = new Date("2026-01-01T00:00:00Z");
    await leerConCache(webDb(), ids, "vieja", async () => lectura(1), () => t0);
    await expect(podarCacheGsc(webDb())).rejects.toThrow();
    const borradas = await podarCacheGsc(workerDb(), new Date("2026-06-01T00:00:00Z"));
    expect(borradas).toBeGreaterThanOrEqual(1);
  });
});
