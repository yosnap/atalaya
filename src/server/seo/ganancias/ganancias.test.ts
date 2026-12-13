import { describe, expect, it } from "vitest";
import { esUrlHttp, GANANCIAS_VISTAS, tipoGananciasInvalido, type GananciaVista } from "../../../shared/ganancias";
import type { WorkspaceData } from "../../db";
import { closeDatabasesAfterAll, webDb } from "../../db/test/helpers";
import { OTHERS_LABEL } from "../../sources/search-console/queries";
import { calcularPeriodos } from "../../sources/search-console/periodos";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { claveCache, leerConCache, vaciarMemoGsc } from "../gsc-cache";
import type { FilaCruda } from "../gsc-agregacion";
import type { InformeDeps } from "../gsc-informe";
import { calcularGanancias, type LecturasGanancias } from "./index";
import { gananciasRapidas } from "./lectura";

closeDatabasesAfterAll();

const f = (clave: string, clics: number, impresiones: number, posicion: number): FilaCruda => ({ keys: [clave], clicks: clics, impressions: impresiones, position: posicion });

function lecturas(c: { actual: FilaCruda[]; previo: FilaCruda[] }, p: { actual: FilaCruda[]; previo: FilaCruda[] } = { actual: [], previo: [] }, trunc = { actual: false, previo: false }): LecturasGanancias {
  return {
    consultas: { ...c, actualTruncado: trunc.actual, previoTruncado: trunc.previo },
    paginas: { ...p, actualTruncado: false, previoTruncado: false },
  };
}
const claves = (r: ReturnType<typeof calcularGanancias>, v: GananciaVista) => r[v].filas.map((x) => x.clave);

describe("clasificación de ganancias rápidas", () => {
  it("consultas perdidas: umbral de 50 impresiones previas y ausencia o menos de 10 ahora", () => {
    const r = calcularGanancias(lecturas({
      previo: [f("a", 5, 50, 4), f("b", 5, 49, 4), f("c", 5, 80, 4), f("d", 5, 80, 4)],
      actual: [f("c", 1, 9, 9), f("d", 1, 10, 9)],
    }));
    expect(claves(r, "consultas-perdidas").sort()).toEqual(["a", "c"]);
    expect(r["consultas-perdidas"].total).toBe(2);
  });

  it("consultas que caen: límite exacto del 30 % y mínimo de 10 clics previos", () => {
    const r = calcularGanancias(lecturas({
      previo: [f("justo", 10, 100, 5), f("casi", 10, 100, 5), f("pocos", 9, 100, 5), f("sube", 10, 100, 5)],
      actual: [f("justo", 7, 100, 5), f("casi", 8, 100, 5), f("pocos", 0, 100, 5), f("sube", 20, 100, 5)],
    }));
    expect(claves(r, "consultas-que-caen")).toEqual(["justo"]);
    expect(claves(r, "consultas-crecientes")).toEqual(["sube"]);
  });

  it("crecientes exige subida del 30 % y al menos 5 clics más", () => {
    const r = calcularGanancias(lecturas({
      previo: [f("a", 10, 100, 5), f("b", 2, 100, 5), f("c", 10, 100, 5)],
      actual: [f("a", 15, 100, 5), f("b", 4, 100, 5), f("c", 14, 100, 5)],
    }));
    expect(claves(r, "consultas-crecientes")).toEqual(["a"]);
  });

  it("oportunidades de CTR: CTR menor de la mitad del esperado, posición 10 o mejor y 200 impresiones", () => {
    const r = calcularGanancias(lecturas({
      previo: [],
      actual: [f("bajo", 2, 1000, 1), f("normal", 200, 1000, 1), f("lejos", 0, 1000, 11), f("pocas", 0, 199, 1), f("limite", 143, 1000, 1)],
    }));
    expect(claves(r, "ctr-oportunidades")).toEqual(["bajo"]);
    expect(r["ctr-oportunidades"].filas[0]?.potencial).toBe(283);
  });

  it("segunda página: posición entre 10,1 y 20 con 50 impresiones", () => {
    const r = calcularGanancias(lecturas({
      previo: [],
      actual: [f("diez", 1, 100, 10), f("diez1", 1, 100, 10.1), f("veinte", 1, 100, 20), f("veinte1", 1, 100, 20.1), f("pocas", 1, 49, 12)],
    }));
    expect(claves(r, "palabras-segunda-pagina").sort()).toEqual(["diez1", "veinte"]);
  });

  it("nuevas oportunidades: ausentes antes, 50 impresiones y posición 20 o mejor", () => {
    const r = calcularGanancias(lecturas({
      previo: [f("vieja", 1, 500, 5), f("residual", 0, 9, 5)],
      actual: [f("nueva", 1, 50, 20), f("vieja", 1, 500, 5), f("residual", 1, 60, 8), f("poca", 1, 49, 5), f("lejos", 1, 80, 21)],
    }));
    expect(claves(r, "nuevas-oportunidades").sort()).toEqual(["nueva", "residual"]);
  });

  it("visibilidad sin clics y deterioro del contenido", () => {
    const r = calcularGanancias(lecturas(
      { previo: [f("v", 10, 100, 5), f("w", 10, 100, 5)], actual: [f("v", 10, 130, 5), f("w", 12, 130, 5)] },
      { previo: [f("/a", 10, 100, 3), f("/b", 10, 100, 3)], actual: [f("/a", 5, 80, 5), f("/b", 5, 80, 4.9)] },
    ));
    expect(claves(r, "visibilidad-sin-clics")).toEqual(["v"]);
    expect(claves(r, "deterioro-del-contenido")).toEqual(["/a"]);
  });

  it("páginas que caen y en ascenso", () => {
    const r = calcularGanancias(lecturas(
      { previo: [], actual: [] },
      { previo: [f("/cae", 20, 200, 4), f("/sube", 10, 200, 4)], actual: [f("/cae", 10, 200, 4), f("/sube", 20, 200, 4)] },
    ));
    expect(claves(r, "paginas-que-caen")).toEqual(["/cae"]);
    expect(claves(r, "paginas-en-ascenso")).toEqual(["/sube"]);
  });

  it("ignora (otros), claves vacías y posición 0", () => {
    const r = calcularGanancias(lecturas({
      previo: [f(OTHERS_LABEL, 50, 5000, 3), f("", 50, 5000, 3), f("x", 5, 100, 3)],
      actual: [f("x", 1, 100, 0)],
    }));
    expect(claves(r, "consultas-perdidas")).toEqual([]);
    expect(r["consultas-que-caen"].filas).toEqual([]);
    expect(r["palabras-segunda-pagina"].total).toBe(0);
  });

  it("con la lectura actual truncada no lista perdidas y con la anterior truncada no lista nuevas", () => {
    const a = calcularGanancias(lecturas({ previo: [f("a", 5, 100, 4)], actual: [] }, undefined, { actual: true, previo: false }));
    expect(a["consultas-perdidas"]).toEqual({ total: 0, filas: [], fiable: false, incompleto: true });
    const b = calcularGanancias(lecturas({ previo: [], actual: [f("n", 5, 100, 4)] }, undefined, { actual: false, previo: true }));
    expect(b["nuevas-oportunidades"].fiable).toBe(false);
    expect(b["consultas-crecientes"].fiable).toBe(true);
  });

  it("el total cuenta todo y las filas se recortan a 100, ordenadas por impacto", () => {
    const previo = Array.from({ length: 150 }, (_, i) => f(`q${String(i).padStart(3, "0")}`, i, 100, 5));
    const r = calcularGanancias(lecturas({ previo, actual: [] }));
    expect(r["consultas-perdidas"].total).toBe(150);
    expect(r["consultas-perdidas"].filas).toHaveLength(100);
    expect(r["consultas-perdidas"].filas[0]?.clave).toBe("q149");
  });

  it("todas las vistas del catálogo tienen resultado", () => {
    const r = calcularGanancias(lecturas({ previo: [], actual: [] }));
    for (const v of GANANCIAS_VISTAS) expect(r[v]).toEqual({ total: 0, filas: [], fiable: true, incompleto: false });
  });
});

const AHORA = new Date("2026-12-10T10:00:00Z");
const PROP = { accountId: "cuenta-gsc", site: "sc-domain:ejemplo.com" };

function depsDe(peticiones: string[]): InformeDeps {
  return {
    db: webDb(),
    getData: () => ({ connections: { list: async () => [{ source: "search_console", status: "active", providerAccountId: PROP.accountId, resourceId: PROP.site }] }, seo: { listKeywords: async () => [] } }) as unknown as WorkspaceData,
    transport: async (p: { url: string }) => {
      peticiones.push(p.url);
      throw new Error("sin red");
    },
    tokens: { getAuthorization: async () => "Bearer prueba" },
    logger: { error: () => undefined, warn: () => undefined, info: () => undefined, debug: () => undefined },
  } as unknown as InformeDeps;
}

async function sembrarDos(ids: { workspaceId: string; siteId: string }, consultas: FilaCruda[]) {
  const p = calcularPeriodos("28d", AHORA);
  for (const [periodo, dims, filas] of [
    [p.actual, ["query"], consultas],
    [p.anterior!, ["query"], []],
    [p.actual, ["page"], []],
    [p.anterior!, ["page"], []],
  ] as const) await leerConCache(webDb(), ids, claveCache(PROP, periodo, [...dims]), async () => ({ filas: [...filas], truncado: false }), () => AHORA);
}

describe("páginas que caen, truncado, umbrales enteros y tipo inválido", () => {
  const vacio = { actual: [], previo: [] };
  it("una página con clics previos que ahora falta o tiene pocas impresiones aparece como 0 clics", () => {
    const r = calcularGanancias(lecturas(vacio, {
      previo: [f("/falta", 200, 900, 3), f("/pocas", 50, 400, 3), f("/pocos-clics", 9, 400, 3), f("/estable", 50, 400, 3), f("/baja", 40, 400, 3)],
      actual: [f("/pocas", 0, 9, 3), f("/pocos-clics", 0, 400, 3), f("/estable", 49, 400, 3), f("/baja", 20, 400, 3)],
    }));
    expect(claves(r, "paginas-que-caen")).toEqual(["/falta", "/pocas", "/baja"]);
    expect(r["paginas-que-caen"].filas[0]).toMatchObject({ clics: 0, clicsAnterior: 200 });
  });

  it("las consultas que caen siguen sin incluir las ausentes", () => {
    const r = calcularGanancias(lecturas({ previo: [f("q", 50, 400, 3)], actual: [] }));
    expect(claves(r, "consultas-que-caen")).toEqual([]);
  });

  it("el límite exacto con 30 clics no se pierde por coma flotante", () => {
    const r = calcularGanancias(lecturas({
      previo: [f("sube", 30, 400, 3), f("baja", 30, 400, 3)],
      actual: [f("sube", 39, 400, 3), f("baja", 21, 400, 3)],
    }));
    expect(claves(r, "consultas-crecientes")).toEqual(["sube"]);
    expect(claves(r, "consultas-que-caen")).toEqual(["baja"]);
  });

  it("marca por vista las que dependen de una lectura truncada", () => {
    const r = calcularGanancias({
      consultas: { actual: [], previo: [], actualTruncado: false, previoTruncado: false },
      paginas: { actual: [], previo: [], actualTruncado: true, previoTruncado: false },
    });
    expect(r["paginas-que-caen"]).toMatchObject({ fiable: true, incompleto: true });
    expect(r["paginas-en-ascenso"].incompleto).toBe(true);
    expect(r["consultas-que-caen"].incompleto).toBe(false);
  });

  it("solo enlaza URLs http(s)", () => {
    expect(esUrlHttp("https://a.es/x")).toBe(true);
    expect(esUrlHttp("HTTP://a.es")).toBe(true);
    for (const malo of ["javascript:alert(1)", "data:text/html,x", "//a.es", "/ruta"]) expect(esUrlHttp(malo)).toBe(false);
  });

  it("detecta un tipo inválido y acepta los válidos o ausentes", () => {
    expect(tipoGananciasInvalido("xx")).toBe("xx");
    expect(tipoGananciasInvalido(undefined)).toBeUndefined();
    expect(tipoGananciasInvalido("paginas-que-caen")).toBeUndefined();
  });
});

describe("lectura de ganancias rápidas", () => {
  it("lee de la caché sin salir a Google y no mezcla espacios", async () => {
    vaciarMemoGsc();
    const a = await seedSpaceWithSite();
    const b = await seedSpaceWithSite();
    const idsA = { workspaceId: a.workspaceId, siteId: a.site.id };
    const idsB = { workspaceId: b.workspaceId, siteId: b.site.id };
    await sembrarDos(idsA, [f("solo-a", 1, 100, 12)]);
    await sembrarDos(idsB, [f("solo-b", 1, 100, 12)]);
    const peticiones: string[] = [];
    const ra = await gananciasRapidas(depsDe(peticiones), idsA, () => AHORA);
    const rb = await gananciasRapidas(depsDe(peticiones), idsB, () => AHORA);
    expect(ra.ganancias?.vistas["palabras-segunda-pagina"].filas.map((x) => x.clave)).toEqual(["solo-a"]);
    expect(rb.ganancias?.vistas["palabras-segunda-pagina"].filas.map((x) => x.clave)).toEqual(["solo-b"]);
    expect(peticiones).toEqual([]);
  });

  it("sin conexión devuelve el estado y no lee nada", async () => {
    vaciarMemoGsc();
    const s = await seedSpaceWithSite();
    const deps = { ...depsDe([]), getData: () => ({ connections: { list: async () => [] }, seo: { listKeywords: async () => [] } }) as unknown as WorkspaceData } as InformeDeps;
    const r = await gananciasRapidas(deps, { workspaceId: s.workspaceId, siteId: s.site.id }, () => AHORA);
    expect(r.estado).toBe("sin-conexion");
    expect(r.ganancias).toBeNull();
  });
});
