import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { gscReportCache } from "../db/schema";
import { closeDatabasesAfterAll, ownerDb, webDb, workerDb } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { claveCache, dimensionesDeClave, ErrorCacheGsc, GSC_CACHE_MAX_POR_WEB, GSC_CACHE_TTL_MS, GSC_CACHE_TOQUE_MS, leerConCache, podarCacheGsc, vaciarMemoGsc, type LecturaCruda } from "./gsc-cache";

closeDatabasesAfterAll();

const lectura = (clics: number): LecturaCruda => ({ filas: [{ keys: ["a"], clicks: clics, impressions: 10, position: 3 }], truncado: false });
const propiedad = { accountId: "cuenta-1", site: "sc-domain:ejemplo.com" };
const periodo = { from: "2026-11-01", to: "2026-11-28" };

describe("caché de lecturas de Search Console", () => {
  it("la clave no depende de filtros, orden ni página", () => {
    expect(claveCache(propiedad, periodo, ["query"])).toBe(claveCache(propiedad, periodo, ["query"]));
    expect(claveCache(propiedad, periodo, [])).toContain("total");
  });

  it("el tipo de búsqueda forma parte de la clave, salvo web que conserva la de siempre", () => {
    const web = claveCache(propiedad, periodo, ["query"]);
    expect(claveCache(propiedad, periodo, ["query"], { tipo: "web" })).toBe(web);
    const tipos = (["image", "video", "news"] as const).map((tipo) => claveCache(propiedad, periodo, ["query"], { tipo }));
    expect(new Set([web, ...tipos]).size).toBe(4);
    expect(dimensionesDeClave(tipos[0]!.slice(tipos[0]!.indexOf("query")))).toEqual(["query"]);
  });

  it("la lectura de las páginas de una consulta se distingue por consulta y por tipo", () => {
    const a = claveCache(propiedad, periodo, ["page"], { tipo: "image", consulta: "zapatos" });
    expect(a).not.toBe(claveCache(propiedad, periodo, ["page"], { tipo: "image", consulta: "botas" }));
    expect(a).not.toBe(claveCache(propiedad, periodo, ["page"], { tipo: "web", consulta: "zapatos" }));
    expect(a).not.toBe(claveCache(propiedad, periodo, ["page"], { tipo: "image" }));
    expect(a.length).toBeLessThan(300);
    expect(dimensionesDeClave(a.slice(a.indexOf("page")))).toEqual(["page"]);
  });

  it("la clave incluye la propiedad: otra cuenta u otra propiedad no comparten lecturas", () => {
    const a = claveCache(propiedad, periodo, ["query"]);
    expect(claveCache({ ...propiedad, site: "sc-domain:otra.com" }, periodo, ["query"])).not.toBe(a);
    expect(claveCache({ ...propiedad, accountId: "cuenta-2" }, periodo, ["query"])).not.toBe(a);
    expect(a.length).toBeLessThan(300);
  });

  it("al reenlazar la web a otra propiedad se vuelve a leer de Google y no se sirve lo de la anterior", async () => {
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    let llamadas = 0;
    const leer = async () => lectura(++llamadas);
    const t0 = new Date("2026-12-10T10:00:00Z");
    const a = await leerConCache(webDb(), ids, claveCache(propiedad, periodo, ["query"]), leer, () => t0);
    const b = await leerConCache(webDb(), ids, claveCache({ ...propiedad, site: "sc-domain:otra.com" }, periodo, ["query"]), leer, () => t0);
    expect(llamadas).toBe(2);
    expect(a.filas[0]?.clicks).toBe(1);
    expect(b.filas[0]?.clicks).toBe(2);
  });

  it("un fallo de la base de datos sale como error de caché, no como fallo de Google", async () => {
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: "no-es-un-uuid" };
    await expect(leerConCache(webDb(), ids, "x", async () => lectura(1))).rejects.toBeInstanceOf(ErrorCacheGsc);
    const ok = { workspaceId: s.workspaceId, siteId: s.site.id };
    await expect(leerConCache(webDb(), ok, "y", async () => { throw new Error("google"); })).rejects.toThrow("google");
  });

  it("sirve de la memoria sin releer la fila y marca el uso como mucho una vez por hora", async () => {
    vaciarMemoGsc();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    const t0 = new Date("2026-12-10T10:00:00Z");
    await leerConCache(webDb(), ids, "m", async () => lectura(1), () => t0);
    await leerConCache(webDb(), ids, "m", async () => lectura(2), () => new Date(t0.getTime() + 60_000));
    const [antes] = await ownerDb().select().from(gscReportCache).where(eq(gscReportCache.siteId, s.site.id));
    expect(antes?.lastUsedAt.getTime()).toBe(t0.getTime());
    const tarde = new Date(t0.getTime() + GSC_CACHE_TOQUE_MS + 1000);
    await leerConCache(webDb(), ids, "m", async () => lectura(3), () => tarde);
    const [despues] = await ownerDb().select().from(gscReportCache).where(eq(gscReportCache.siteId, s.site.id));
    expect(despues?.lastUsedAt.getTime()).toBe(tarde.getTime());
  });

  it("al llegar al tope no se expulsa una entrada en uso: cae la menos usada, no la más antigua", async () => {
    vaciarMemoGsc();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    const t0 = new Date("2026-12-10T10:00:00Z");
    for (let i = 0; i < GSC_CACHE_MAX_POR_WEB; i++) {
      await leerConCache(webDb(), ids, `u${i}`, async () => lectura(i), () => new Date(t0.getTime() + i * 1000));
    }
    // u0 es la más antigua, pero se vuelve a usar pasada la hora: ya no es la candidata.
    vaciarMemoGsc();
    const uso = new Date(t0.getTime() + GSC_CACHE_TOQUE_MS + 120_000);
    await leerConCache(webDb(), ids, "u0", async () => lectura(99), () => uso);
    await leerConCache(webDb(), ids, "nueva", async () => lectura(1), () => new Date(uso.getTime() + 1000));
    const claves = (await ownerDb().select().from(gscReportCache).where(eq(gscReportCache.siteId, s.site.id))).map((f) => f.cacheKey);
    expect(claves).toHaveLength(GSC_CACHE_MAX_POR_WEB);
    expect(claves).toContain("u0");
    expect(claves).toContain("nueva");
    expect(claves).not.toContain("u1");
  });

  it("reutiliza la lectura vigente y vuelve a leer cuando caduca", async () => {
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    const clave = claveCache(propiedad, periodo, ["query"]);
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

  it("el tope por web sustituye la entrada menos usada sin borrar y no mezcla webs", async () => {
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
