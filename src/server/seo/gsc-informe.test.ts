import { describe, expect, it } from "vitest";
import type { WorkspaceData } from "../db";
import { closeDatabasesAfterAll, webDb } from "../db/test/helpers";
import { calcularPeriodos } from "../sources/search-console/periodos";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { cambiosBusquedas, consultasConocidas, consultasDePagina, type InformeDeps } from "./gsc-informe";
import { claveCache, leerConCache, vaciarMemoGsc, type LecturaCruda } from "./gsc-cache";

closeDatabasesAfterAll();

const AHORA = new Date("2026-12-10T10:00:00Z");
const SITIO = "sc-domain:ejemplo.com";

/** Dependencias con una conexión de Search Console falsa y un transport que cuenta cada petición que sale. */
function montar(opciones: { antesDeGoogle?: () => Promise<void> } = {}) {
  const peticiones: string[] = [];
  const propiedad = { accountId: "cuenta-gsc", site: SITIO };
  const getData = () =>
    ({
      connections: { list: async () => [{ source: "search_console", status: "active", providerAccountId: propiedad.accountId, resourceId: propiedad.site }] },
      seo: { listKeywords: async () => [] },
    }) as unknown as WorkspaceData;
  const deps = {
    db: webDb(),
    getData,
    transport: async (p: { url: string }) => {
      peticiones.push(p.url);
      throw new Error("no debería salir ninguna petición");
    },
    tokens: { getAuthorization: async () => "Bearer prueba" },
    logger: { error: () => undefined, warn: () => undefined, info: () => undefined, debug: () => undefined },
    antesDeGoogle: opciones.antesDeGoogle,
  } as unknown as InformeDeps;
  return { deps, peticiones, propiedad };
}

async function sembrar(ids: { workspaceId: string; siteId: string }, propiedad: { accountId: string; site: string }, lectura: (dims: string[]) => LecturaCruda) {
  const periodos = calcularPeriodos("28d", AHORA);
  for (const periodo of [periodos.actual, ...(periodos.anterior ? [periodos.anterior] : [])]) {
    for (const dims of [["query"]]) await leerConCache(webDb(), ids, claveCache(propiedad, periodo, dims), async () => lectura(dims), () => AHORA);
  }
}

describe("lectura de Search Console desde la caché", () => {
  it("con la caché vigente no sale ninguna petición ni se consume el límite por usuario", async () => {
    vaciarMemoGsc();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    let limite = 0;
    const { deps, peticiones, propiedad } = montar({ antesDeGoogle: async () => void limite++ });
    await sembrar(ids, propiedad, () => ({ filas: [{ keys: ["zapatos"], clicks: 5, impressions: 100, position: 8 }], truncado: false }));
    const r = await cambiosBusquedas(deps, ids, () => AHORA);
    expect(r.estado).toBe("ok");
    expect(limite).toBe(0);
    expect(peticiones).toEqual([]);
  });

  it("sin caché consume el límite justo antes de salir y, si el límite lo corta, no sale nada", async () => {
    vaciarMemoGsc();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    let limite = 0;
    const { deps, peticiones } = montar({
      antesDeGoogle: async () => {
        limite++;
        throw new Error("límite agotado");
      },
    });
    const r = await cambiosBusquedas(deps, ids, () => AHORA);
    expect(r.estado).toBe("error");
    expect(limite).toBeGreaterThan(0);
    expect(peticiones).toEqual([]);
  });

  it("el periodo anterior truncado no marca consultas nuevas y lo avisa", async () => {
    vaciarMemoGsc();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    const { deps, propiedad } = montar();
    const periodos = calcularPeriodos("28d", AHORA);
    const fila = (k: string, pos: number) => ({ keys: [k], clicks: 5, impressions: 100, position: pos });
    await leerConCache(webDb(), ids, claveCache(propiedad, periodos.actual, ["query"]), async () => ({ filas: [fila("nueva", 4)], truncado: false }), () => AHORA);
    if (periodos.anterior) await leerConCache(webDb(), ids, claveCache(propiedad, periodos.anterior, ["query"]), async () => ({ filas: [fila("otra", 9)], truncado: true }), () => AHORA);
    const r = await cambiosBusquedas(deps, ids, () => AHORA);
    expect(r.cambios?.nuevasNoFiables).toBe(true);
    expect(r.cambios?.grupos.nuevas.total).toBe(0);
  });

  it("solo conoce las consultas de la caché de esa web y rango, y no sale a Google", async () => {
    vaciarMemoGsc();
    const s = await seedSpaceWithSite();
    const otra = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    const { deps, peticiones, propiedad } = montar();
    await sembrar(ids, propiedad, () => ({ filas: [{ keys: ["Zapatos de Piel"], clicks: 1, impressions: 20, position: 3 }], truncado: false }));
    const conocidas = await consultasConocidas(deps, ids, "28d", () => AHORA);
    expect([...conocidas.values()]).toEqual(["Zapatos de Piel"]);
    expect(conocidas.get("zapatos de piel")).toBe("Zapatos de Piel");
    expect((await consultasConocidas(deps, { workspaceId: otra.workspaceId, siteId: otra.site.id }, "28d", () => AHORA)).size).toBe(0);
    expect(peticiones).toEqual([]);
  });
});

describe("consultas de una URL", () => {
  it("pide a Google solo las filas que se van a enseñar (un tope pequeño, no 25.000)", async () => {
    vaciarMemoGsc();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    const { deps } = montar();
    await s.data.modules.setForWorkspace("seo", true);
    await s.data.modules.setForSite(s.site.id, "seo", true);
    const cuerpos: Array<{ rowLimit: number }> = [];
    (deps as unknown as { transport: unknown }).transport = async (p: { url: string; body?: string }) => {
      cuerpos.push(typeof p.body === "string" ? JSON.parse(p.body) : (p.body as never));
      return { status: 200, headers: {}, body: JSON.stringify({ rows: [{ keys: ["zapatos"], clicks: 1, impressions: 10, position: 3 }] }) };
    };
    const r = await consultasDePagina(deps, ids, { url: "https://ejemplo.com/pagina" }, () => AHORA);
    expect(r.estado).toBe("ok");
    expect(cuerpos).toHaveLength(1);
    expect(cuerpos[0]!.rowLimit).toBeLessThanOrEqual(101);
  });
});
