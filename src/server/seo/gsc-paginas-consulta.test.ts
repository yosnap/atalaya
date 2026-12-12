import { describe, expect, it } from "vitest";
import type { WorkspaceData } from "../db";
import { siteModule, workspaceModule } from "../db/schema";
import { closeDatabasesAfterAll, ownerDb, webDb } from "../db/test/helpers";
import { calcularPeriodos } from "../sources/search-console/periodos";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { cambiosBusquedas, informeSearchConsole, paginasDeConsulta, type InformeDeps } from "./gsc-informe";
import { claveCache, leerConCache, vaciarMemoGsc } from "./gsc-cache";

closeDatabasesAfterAll();

const AHORA = new Date("2026-12-10T10:00:00Z");
const SITIO = "sc-domain:ejemplo.com";
const propiedad = { accountId: "cuenta-gsc", site: SITIO };

/** Dependencias con una conexión falsa de Search Console y un transport doble que guarda el cuerpo de cada petición. */
function montar(filasDePagina: { keys: string[]; clicks: number; impressions: number; position: number }[] = []) {
  const cuerpos: Record<string, unknown>[] = [];
  const getData = () =>
    ({
      connections: { list: async () => [{ source: "search_console", status: "active", providerAccountId: propiedad.accountId, resourceId: propiedad.site }] },
      seo: { listKeywords: async () => [] },
    }) as unknown as WorkspaceData;
  const deps = {
    db: webDb(),
    getData,
    transport: async (p: { body?: string }) => {
      cuerpos.push(JSON.parse(p.body ?? "{}") as Record<string, unknown>);
      return { status: 200, headers: {}, body: JSON.stringify({ rows: filasDePagina }) };
    },
    tokens: { getAuthorization: async () => "Bearer prueba" },
    logger: { error: () => undefined, warn: () => undefined, info: () => undefined, debug: () => undefined },
  } as unknown as InformeDeps;
  return { deps, cuerpos };
}

async function encenderSeo(ids: { workspaceId: string; siteId: string }) {
  await ownerDb().insert(workspaceModule).values({ workspaceId: ids.workspaceId, module: "seo", enabled: true }).onConflictDoUpdate({ target: [workspaceModule.workspaceId, workspaceModule.module], set: { enabled: true } });
  await ownerDb().insert(siteModule).values({ workspaceId: ids.workspaceId, siteId: ids.siteId, module: "seo", enabled: true }).onConflictDoUpdate({ target: [siteModule.siteId, siteModule.module], set: { enabled: true } });
}

async function sembrarConsultas(ids: { workspaceId: string; siteId: string }, tipo?: "image") {
  await encenderSeo(ids);
  const periodos = calcularPeriodos("28d", AHORA);
  await leerConCache(webDb(), ids, claveCache(propiedad, periodos.actual, ["query"], { tipo }), async () => ({ filas: [{ keys: ["Zapatos de Piel"], clicks: 5, impressions: 100, position: 8 }], truncado: false }), () => AHORA);
}

describe("páginas de una consulta", () => {
  it("lee con dimensión page y filtro query igual, agrega por URL, ordena por clics y usa la caché la segunda vez", async () => {
    vaciarMemoGsc();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    await sembrarConsultas(ids);
    const { deps, cuerpos } = montar([
      { keys: ["https://ejemplo.com/a"], clicks: 2, impressions: 50, position: 9 },
      { keys: ["https://ejemplo.com/b"], clicks: 7, impressions: 40, position: 3 },
    ]);
    const entrada = { rango: "28d" as const, tipoBusqueda: "web" as const, consulta: "zapatos de piel" };
    const r = await paginasDeConsulta(deps, ids, entrada, () => AHORA);
    expect(r.estado).toBe("ok");
    expect(r.consulta).toBe("Zapatos de Piel");
    expect(r.paginas.map((p) => p.url)).toEqual(["https://ejemplo.com/b", "https://ejemplo.com/a"]);
    expect(r.paginas[0]).toMatchObject({ clics: 7, impresiones: 40, ctr: 7 / 40, posicion: 3 });
    expect(cuerpos).toHaveLength(1);
    expect(cuerpos[0]).toMatchObject({ dimensions: ["page"], type: "web", dimensionFilterGroups: [{ filters: [{ dimension: "query", operator: "equals", expression: "Zapatos de Piel" }] }] });
    await paginasDeConsulta(deps, ids, entrada, () => AHORA);
    expect(cuerpos).toHaveLength(1);
  });

  it("pasa el tipo de búsqueda a Google y no comparte caché entre tipos", async () => {
    vaciarMemoGsc();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    await sembrarConsultas(ids);
    const { deps, cuerpos } = montar([{ keys: ["https://ejemplo.com/a"], clicks: 1, impressions: 10, position: 4 }]);
    await paginasDeConsulta(deps, ids, { rango: "28d", tipoBusqueda: "imagen", consulta: "zapatos de piel" }, () => AHORA);
    await paginasDeConsulta(deps, ids, { rango: "28d", tipoBusqueda: "web", consulta: "zapatos de piel" }, () => AHORA);
    expect(cuerpos.map((c) => c["type"])).toEqual(["image", "web"]);
  });

  it("una consulta que la web no conoce no sale a Google", async () => {
    vaciarMemoGsc();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    await sembrarConsultas(ids);
    const { deps, cuerpos } = montar();
    const r = await paginasDeConsulta(deps, ids, { rango: "28d", tipoBusqueda: "web", consulta: "inventada" }, () => AHORA);
    expect(r.paginas).toEqual([]);
    expect(r.mensaje).toContain("no aparece");
    expect(cuerpos).toEqual([]);
  });

  it("el límite por usuario corta antes de salir a Google y llega tal cual", async () => {
    vaciarMemoGsc();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    await sembrarConsultas(ids);
    const { deps, cuerpos } = montar();
    const limite = Object.assign(new Error("limite"), { name: "LimitePeticionesError" });
    await expect(paginasDeConsulta({ ...deps, antesDeGoogle: async () => { throw limite; } }, ids, { rango: "28d", tipoBusqueda: "web", consulta: "zapatos de piel" }, () => AHORA)).rejects.toBe(limite);
    expect(cuerpos).toEqual([]);
  });
});

describe("tipo de búsqueda en el informe", () => {
  it("el informe y los cambios piden a Google el tipo elegido", async () => {
    vaciarMemoGsc();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    await encenderSeo(ids);
    const { deps, cuerpos } = montar();
    await informeSearchConsole(deps, { seo: { listKeywords: async () => [] } } as unknown as WorkspaceData, ids, { siteId: s.site.id, rango: "28d", pestana: "consultas", filtro: "", orden: "clics", pagina: 1, tipoBusqueda: "video" }, () => AHORA);
    expect(cuerpos.length).toBeGreaterThan(0);
    expect(new Set(cuerpos.map((c) => c["type"]))).toEqual(new Set(["video"]));
    cuerpos.length = 0;
    await cambiosBusquedas(deps, ids, () => AHORA, "noticias");
    expect(new Set(cuerpos.map((c) => c["type"]))).toEqual(new Set(["news"]));
  });
});
