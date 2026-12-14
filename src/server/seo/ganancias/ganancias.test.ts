import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { esUrlHttp, GANANCIAS_VISTAS, tipoGananciasInvalido, usaRastreo, type GananciaVista } from "../../../shared/ganancias";
import type { WorkspaceData } from "../../db";
import { createSeoCrawlerRepository } from "../../db/repositories/seo-crawler";
import { seoAudit } from "../../db/schema/seo";
import { closeDatabasesAfterAll, ownerDb, webDb, workerDb } from "../../db/test/helpers";
import { construirDetalle } from "../crawler-detail";
import { guardarDetalleRastreo } from "../crawler-persist";
import { OTHERS_LABEL } from "../../sources/search-console/queries";
import { calcularPeriodos } from "../../sources/search-console/periodos";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { claveCache, leerConCache, vaciarMemoGsc } from "../gsc-cache";
import type { FilaCruda } from "../gsc-agregacion";
import type { InformeDeps } from "../gsc-informe";
import { claveUrl } from "./cruces";
import { calcularGanancias, type LecturasGanancias } from "./index";
import { gananciasRapidas } from "./lectura";

closeDatabasesAfterAll();

const f = (clave: string, clics: number, impresiones: number, posicion: number): FilaCruda => ({ keys: [clave], clicks: clics, impressions: impresiones, position: posicion });

const cp = (consulta: string, pagina: string, clics: number, impresiones: number, posicion: number): FilaCruda => ({ keys: [consulta, pagina], clicks: clics, impressions: impresiones, position: posicion });

function lecturas(c: { actual: FilaCruda[]; previo: FilaCruda[] }, p: { actual: FilaCruda[]; previo: FilaCruda[] } = { actual: [], previo: [] }, trunc = { actual: false, previo: false }, cruce: { actual: FilaCruda[]; truncado: boolean } = { actual: [], truncado: false }): LecturasGanancias {
  return {
    cruce,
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
    for (const v of GANANCIAS_VISTAS) {
      if (v === "oportunidades-enlaces-internos") expect(r[v]).toEqual({ total: 0, filas: [], fiable: false, incompleto: false, sinRastreo: true });
      else if (usaRastreo(v)) expect(r[v]).toEqual({ total: 0, filas: [], fiable: false, incompleto: false, sinCalcular: true });
      else expect(r[v]).toEqual({ total: 0, filas: [], fiable: true, incompleto: false });
    }
  });
});

describe("cruces consulta x página", () => {
  const vacio = { actual: [], previo: [] };
  const conCruce = (actual: FilaCruda[], previo: FilaCruda[] = [], truncado = false, previoTruncado = false) =>
    calcularGanancias(lecturas({ actual: [], previo }, vacio, { actual: false, previo: previoTruncado }, { actual, truncado }));

  it("canibalización: dos URLs con 10 impresiones y la segunda con el 20 % de la consulta", () => {
    const r = conCruce([
      cp("dos", "/a", 5, 80, 4), cp("dos", "/b", 1, 20, 7),
      cp("una", "/a", 5, 100, 4),
      cp("poco", "/a", 5, 90, 4), cp("poco", "/b", 1, 19, 9), cp("poco", "/c", 1, 9, 9),
      cp("justo", "/a", 5, 40, 4), cp("justo", "/b", 1, 10, 9),
      cp("pocas-impr", "/a", 1, 30, 4), cp("pocas-impr", "/b", 1, 19, 9),
      cp("otros", "/a", 1, 90, 4),
    ]);
    expect(claves(r, "riesgos-de-canibalizacion")).toEqual(["dos", "justo"]);
    const dos = r["riesgos-de-canibalizacion"].filas[0]!;
    expect(dos).toMatchObject({ clics: 6, impresiones: 100, urlsTotal: 2 });
    expect(dos.urls?.map((u) => u.url)).toEqual(["/a", "/b"]);
    expect(dos.posicion).toBeCloseTo(4.6);
  });

  it("canibalización acota las URLs mostradas y cuenta todas", () => {
    const filas = Array.from({ length: 8 }, (_, i) => cp("q", `/p${i}`, 0, i === 0 ? 40 : i === 1 ? 30 : 10, 5));
    const fila = conCruce(filas)["riesgos-de-canibalizacion"].filas[0]!;
    expect(fila.urls).toHaveLength(5);
    expect(fila.urlsTotal).toBe(8);
  });

  it("distancia sorprendente: 8,0 entra, 7,9 no; 20 entra, 20,1 no; 50 impresiones", () => {
    const r = conCruce([
      cp("a", "/x", 1, 60, 8), cp("b", "/x", 1, 60, 7.9), cp("c", "/x", 1, 60, 20), cp("d", "/x", 1, 60, 20.1),
      cp("e", "/x", 1, 49, 12), cp("f", "/x", 1, 50, 0), cp("a", "/y", 3, 90, 15),
    ]);
    expect(r["paginas-distancia-sorprendente"].filas.map((x) => [x.clave, x.pagina])).toEqual([["a", "/y"], ["a", "/x"], ["c", "/x"]]);
    expect(r["paginas-distancia-sorprendente"].total).toBe(3);
  });

  it("contenido nuevo: sin presencia antes y ninguna URL mejor que la posición 20", () => {
    const r = conCruce(
      [
        cp("lejos", "/a", 0, 60, 20.1), cp("lejos", "/b", 0, 10, 35),
        cp("borde", "/a", 0, 60, 20),
        cp("repartida", "/a", 0, 30, 25), cp("repartida", "/b", 0, 30, 18),
        cp("conocida", "/a", 0, 80, 30),
        cp("residual", "/a", 0, 80, 30),
        cp("pocas", "/a", 0, 49, 30),
      ],
      [f("conocida", 2, 500, 9), f("residual", 0, 9, 30)],
    );
    expect(claves(r, "oportunidades-de-contenido").sort()).toEqual(["lejos", "residual"]);
    expect(r["oportunidades-de-contenido"].filas.find((x) => x.clave === "lejos")).toMatchObject({ pagina: "/a", posicion: 20.1, impresiones: 60, ctr: 0 });
  });

  it("ignora (otros), claves vacías y páginas vacías", () => {
    const r = conCruce([cp(OTHERS_LABEL, "/a", 1, 90, 12), cp("", "/a", 1, 90, 12), cp("q", "", 1, 90, 12)]);
    expect(r["paginas-distancia-sorprendente"].total).toBe(0);
  });

  it("lectura cruzada truncada: distancia con «≥N»; canibalización y contenido sin listar; previo truncado también oculta contenido", () => {
    const filas = [cp("q", "/a", 0, 80, 30), cp("q2", "/a", 0, 80, 12), cp("c", "/a", 0, 80, 4), cp("c", "/b", 0, 30, 6)];
    const t = conCruce(filas, [], true);
    expect(t["riesgos-de-canibalizacion"]).toEqual({ total: 0, filas: [], fiable: false, incompleto: true });
    expect(conCruce(filas)["riesgos-de-canibalizacion"].total).toBe(1);
    expect(t["paginas-distancia-sorprendente"]).toMatchObject({ total: 1, fiable: true, incompleto: true });
    expect(t["oportunidades-de-contenido"]).toEqual({ total: 0, filas: [], fiable: false, incompleto: true });
    const p = conCruce(filas, [], false, true);
    expect(p["oportunidades-de-contenido"].fiable).toBe(false);
    expect(p["paginas-distancia-sorprendente"].incompleto).toBe(false);
  });

  it("sin lectura cruzada las tres vistas quedan sin calcular, sin cifra ni cero engañoso", () => {
    const r = calcularGanancias({ ...lecturas({ actual: [], previo: [] }), cruce: null });
    for (const v of ["riesgos-de-canibalizacion", "paginas-distancia-sorprendente", "oportunidades-de-contenido"] as const) {
      expect(r[v]).toEqual({ total: 0, filas: [], fiable: false, incompleto: false, sinCalcular: true });
    }
    expect(r["consultas-perdidas"].sinCalcular).toBeUndefined();
  });

  it("la posición se compara con el decimal que se muestra", () => {
    const r = conCruce([cp("a", "/x", 1, 60, 7.96), cp("b", "/x", 1, 60, 7.94), cp("c", "/x", 1, 60, 20.04), cp("d", "/x", 1, 60, 20.06)]);
    expect(r["paginas-distancia-sorprendente"].filas.map((x) => x.clave).sort()).toEqual(["a", "c"]);
    const c = conCruce([cp("ok", "/x", 0, 60, 20.04), cp("entra", "/x", 0, 60, 20.06)]);
    expect(claves(c, "oportunidades-de-contenido")).toEqual(["entra"]);
  });

  it("canibalización pondera la posición sobre todas las URLs de la consulta y contenido describe una sola URL", () => {
    const r = conCruce([cp("q", "/a", 0, 80, 4), cp("q", "/b", 0, 25, 6), cp("q", "/c", 0, 5, 10), cp("n", "/a", 3, 40, 25), cp("n", "/b", 1, 40, 30)]);
    expect(r["riesgos-de-canibalizacion"].filas.find((x) => x.clave === "q")?.posicion).toBeCloseTo((80 * 4 + 25 * 6 + 5 * 10) / 110);
    expect(r["oportunidades-de-contenido"].filas[0]).toMatchObject({ clave: "n", pagina: "/a", clics: 3, impresiones: 40, posicion: 25 });
    expect(r["oportunidades-de-contenido"].filas[0]?.ctr).toBeCloseTo(3 / 40);
  });

  it("25.000 filas se clasifican rápido y con memoria acotada, y el total coincide con las filas contadas", () => {
    const filas: FilaCruda[] = [];
    let esperadas = 0;
    for (let i = 0; i < 25_000; i++) {
      const posicion = 1 + (i % 40) + (i % 7) / 10;
      const impresiones = 20 + (i % 90);
      if (impresiones >= 50 && posicion >= 8 && posicion <= 20) esperadas++;
      filas.push(cp(`consulta ${i % 9000}`, `https://e.es/p${i % 300}`, i % 5, impresiones, posicion));
    }
    const antes = process.memoryUsage().heapUsed;
    const inicio = performance.now();
    const r = conCruce(filas);
    const ms = performance.now() - inicio;
    const mb = (process.memoryUsage().heapUsed - antes) / 1_048_576;
    expect(ms).toBeLessThan(2000);
    expect(mb).toBeLessThan(150);
    expect(r["paginas-distancia-sorprendente"].total).toBe(esperadas);
    expect(r["paginas-distancia-sorprendente"].filas).toHaveLength(100);
  });
});

const AHORA = new Date("2026-12-10T10:00:00Z");
const PROP = { accountId: "cuenta-gsc", site: "sc-domain:ejemplo.com" };

function depsDe(peticiones: string[]): InformeDeps {
  return {
    db: webDb(),
    getData: (workspaceId: string) => ({ crawler: createSeoCrawlerRepository(webDb(), workspaceId), connections: { list: async () => [{ source: "search_console", status: "active", providerAccountId: PROP.accountId, resourceId: PROP.site }] }, seo: { listKeywords: async () => [] } }) as unknown as WorkspaceData,
    transport: async (p: { url: string }) => {
      peticiones.push(p.url);
      throw new Error("sin red");
    },
    tokens: { getAuthorization: async () => "Bearer prueba" },
    logger: { error: () => undefined, warn: () => undefined, info: () => undefined, debug: () => undefined },
  } as unknown as InformeDeps;
}

async function sembrarDos(ids: { workspaceId: string; siteId: string }, consultas: FilaCruda[], cruce: FilaCruda[] = []) {
  const p = calcularPeriodos("28d", AHORA);
  for (const [periodo, dims, filas] of [
    [p.actual, ["query"], consultas],
    [p.anterior!, ["query"], []],
    [p.actual, ["page"], []],
    [p.anterior!, ["page"], []],
    [p.actual, ["query", "page"], cruce],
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
      cruce: { actual: [], truncado: false },
    });
    expect(r["paginas-que-caen"]).toMatchObject({ fiable: true, incompleto: true });
    expect(r["paginas-en-ascenso"].incompleto).toBe(true);
    expect(r["consultas-que-caen"].incompleto).toBe(false);
  });

  it("solo enlaza URLs http(s)", () => {
    expect(esUrlHttp("https://a.es/x")).toBe(true);
    expect(esUrlHttp("HTTP://a.es")).toBe(true);
    for (const malo of ["javascript:alert(1)", "data:text/html,x", "//a.es", "/ruta", "https://a b.es", "https://\u0001a.es", "ftp://a.es"]) expect(esUrlHttp(malo)).toBe(false);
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
    await sembrarDos(idsA, [f("solo-a", 1, 100, 12)], [cp("solo-a", "/a", 1, 100, 12)]);
    await sembrarDos(idsB, [f("solo-b", 1, 100, 12)], [cp("solo-b", "/b", 1, 100, 12)]);
    const peticiones: string[] = [];
    const ra = await gananciasRapidas(depsDe(peticiones), idsA, () => AHORA);
    const rb = await gananciasRapidas(depsDe(peticiones), idsB, () => AHORA);
    expect(ra.ganancias?.vistas["palabras-segunda-pagina"].filas.map((x) => x.clave)).toEqual(["solo-a"]);
    expect(rb.ganancias?.vistas["palabras-segunda-pagina"].filas.map((x) => x.clave)).toEqual(["solo-b"]);
    expect(ra.ganancias?.vistas["paginas-distancia-sorprendente"].filas.map((x) => x.pagina)).toEqual(["/a"]);
    expect(rb.ganancias?.vistas["paginas-distancia-sorprendente"].filas.map((x) => x.pagina)).toEqual(["/b"]);
    // Cambiar de vista no hace nada: solo se lee lo cacheado y no hay peticiones nuevas.
    expect(peticiones).toEqual([]);
  });

  it("solo lee consulta x página cuando se pide", async () => {
    vaciarMemoGsc();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    await sembrarDos(ids, [f("q", 1, 100, 12)], []);
    const p = calcularPeriodos("28d", AHORA);
    await leerConCache(webDb(), ids, claveCache(PROP, p.actual, ["query", "page"]), async () => { throw new Error("no debería leerse"); }, () => new Date(AHORA.getTime() + 13 * 3_600_000)).catch(() => undefined);
    const peticiones: string[] = [];
    const sin = await gananciasRapidas(depsDe(peticiones), ids, () => AHORA, false);
    expect(sin.estado).toBe("ok");
    expect(sin.ganancias?.vistas["riesgos-de-canibalizacion"].sinCalcular).toBe(true);
    expect(sin.ganancias?.vistas["palabras-segunda-pagina"].total).toBe(1);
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

describe("oportunidades de enlaces internos", () => {
  const sitio = "https://www.ejemplo.com";
  const entrantes = (...pares: [string, number][]) => ({ entrantes: new Map(pares.map(([u, n]) => [claveUrl(u)!, n] as [string, number])) });
  const incompleto = (...pares: [string, number][]) => ({ ...entrantes(...pares), incompleto: true });
  const calcular = (cruce: FilaCruda[], enlaces: ReturnType<typeof entrantes> | null) =>
    calcularGanancias({ ...lecturas({ actual: [], previo: [] }, undefined, undefined, { actual: cruce, truncado: false }), enlaces })["oportunidades-enlaces-internos"];

  it("umbrales: 50 impresiones, posición 4 a 20 y hasta 2 enlaces entrantes", () => {
    const r = calcular(
      [
        cp("ok", `${sitio}/ok`, 1, 50, 4), cp("pocas", `${sitio}/pocas`, 1, 49, 8), cp("alta", `${sitio}/alta`, 1, 90, 3.9), cp("lejos", `${sitio}/lejos`, 1, 90, 20.1),
        cp("limite", `${sitio}/limite`, 1, 90, 20), cp("muchos", `${sitio}/muchos`, 1, 90, 8), cp("dos", `${sitio}/dos`, 1, 90, 8), cp("tres", `${sitio}/tres`, 1, 90, 8),
      ],
      entrantes([`${sitio}/ok`, 0], [`${sitio}/pocas`, 0], [`${sitio}/alta`, 0], [`${sitio}/lejos`, 0], [`${sitio}/limite`, 1], [`${sitio}/muchos`, 9], [`${sitio}/dos`, 2], [`${sitio}/tres`, 3]),
    );
    expect(r.filas.map((x) => x.clave).sort()).toEqual(["dos", "limite", "ok"]);
    expect(r.total).toBe(3);
    expect(r.filas.find((x) => x.clave === "limite")?.enlacesEntrantes).toBe(1);
    expect(r.fiable).toBe(true);
  });

  it("casa con o sin www, esquema y barra final, y omite lo que el rastreo no conoce; una fila por página con su mejor consulta", () => {
    const r = calcular(
      [cp("a", "https://ejemplo.com/p/", 1, 60, 9), cp("b", "http://www.ejemplo.com/p", 1, 200, 9), cp("c", `${sitio}/no-rastreada`, 1, 90, 9)],
      entrantes([`${sitio}/p`, 1]),
    );
    expect(r.filas.map((x) => [x.clave, x.impresiones])).toEqual([["b", 200]]);
  });

  it("con un rastreo truncado no se lista nada y la vista no es fiable (los entrantes son un mínimo)", () => {
    const r = calcular([cp("a", `${sitio}/p`, 1, 90, 9)], incompleto([`${sitio}/p`, 0]));
    expect(r).toMatchObject({ total: 0, filas: [], fiable: false });
  });

  it("cuenta las páginas con demanda que el rastreo no conoce, una vez por página, y no las lista", () => {
    const r = calcular(
      [cp("a", `${sitio}/p?utm_source=x`, 1, 90, 9), cp("b", `${sitio}/p?utm_source=x`, 1, 70, 9), cp("c", `${sitio}/q`, 1, 90, 9), cp("d", `${sitio}/ok`, 1, 90, 9), cp("e", `${sitio}/poca`, 1, 10, 9)],
      entrantes([`${sitio}/ok`, 0]),
    );
    expect(r.filas.map((x) => x.clave)).toEqual(["d"]);
    expect(r.descartadas).toBe(2);
  });

  it("el desempate entre consultas con las mismas impresiones usa el orden alfabético del español", () => {
    const r = calcular([cp("zeta", `${sitio}/p`, 1, 90, 9), cp("árbol", `${sitio}/p`, 1, 90, 9)], entrantes([`${sitio}/p`, 0]));
    expect(r.filas[0]?.clave).toBe("árbol");
  });

  it("sin rastreo no hay cifra y se explica; sin lectura cruzada queda sin calcular", () => {
    expect(calcular([cp("a", `${sitio}/p`, 1, 90, 9)], null)).toEqual({ total: 0, filas: [], fiable: false, incompleto: false, sinRastreo: true });
    const r = calcularGanancias({ ...lecturas({ actual: [], previo: [] }), cruce: null, enlaces: entrantes([`${sitio}/p`, 0]) });
    expect(r["oportunidades-enlaces-internos"].sinCalcular).toBe(true);
  });

  it("lee el último rastreo del espacio y no mezcla espacios", async () => {
    vaciarMemoGsc();
    const a = await seedSpaceWithSite();
    const b = await seedSpaceWithSite();
    const idsA = { workspaceId: a.workspaceId, siteId: a.site.id };
    const idsB = { workspaceId: b.workspaceId, siteId: b.site.id };
    const pagina = `https://ejemplo.com/guia`;
    await sembrarDos(idsA, [f("guia", 1, 100, 9)], [cp("guia", pagina, 1, 100, 9)]);
    await sembrarDos(idsB, [f("guia", 1, 100, 9)], [cp("guia", pagina, 1, 100, 9)]);
    const [au] = await ownerDb().insert(seoAudit).values({ workspaceId: a.workspaceId, siteId: a.site.id, maxPages: 10, status: "terminada", finishedAt: new Date() }).returning({ id: seoAudit.id });
    const ids = { ...idsA, auditId: au!.id };
    const pag = { url: pagina, resource_type: "html", status_code: 200, checks: {}, meta: { title: "Guía", htags: { h1: ["Guía"] } } };
    await guardarDetalleRastreo(workerDb(), ids, construirDetalle({ ids, dominio: "ejemplo.com", paginas: [pag], enlaces: [], recursos: [] }), new Date(), false);
    const ra = await gananciasRapidas(depsDe([]), idsA, () => AHORA, true, true);
    const rb = await gananciasRapidas(depsDe([]), idsB, () => AHORA, true, true);
    expect(ra.ganancias?.vistas["oportunidades-enlaces-internos"].filas.map((x) => [x.clave, x.enlacesEntrantes])).toEqual([["guia", 0]]);
    expect(ra.ganancias?.rastreoFecha).not.toBeNull();
    expect(rb.ganancias?.vistas["oportunidades-enlaces-internos"]).toMatchObject({ sinRastreo: true, total: 0 });
    expect(rb.ganancias?.rastreoFecha).toBeNull();
  });

  it("avisa de rastreo truncado o antiguo, excluye canónicas a otra URL, no lee el inventario sin pedirlo y aísla su fallo", async () => {
    vaciarMemoGsc();
    const a = await seedSpaceWithSite();
    const ids0 = { workspaceId: a.workspaceId, siteId: a.site.id };
    const guia = "https://ejemplo.com/guia";
    const otra = "https://ejemplo.com/otra";
    await sembrarDos(ids0, [f("guia", 1, 100, 9), f("otra", 1, 100, 9)], [cp("guia", guia, 1, 100, 9), cp("otra", otra, 1, 100, 9)]);
    const [au] = await ownerDb()
      .insert(seoAudit)
      .values({ workspaceId: a.workspaceId, siteId: a.site.id, maxPages: 10, status: "terminada", finishedAt: new Date("2026-10-01T00:00:00Z") })
      .returning({ id: seoAudit.id });
    const ids = { ...ids0, auditId: au!.id };
    const html = (url: string, canonical?: string) => ({ url, resource_type: "html", status_code: 200, checks: {}, meta: { title: "T", htags: { h1: ["T"] }, canonical } });
    await guardarDetalleRastreo(workerDb(), ids, construirDetalle({ ids, dominio: "ejemplo.com", paginas: [html(guia), html(otra, guia)], enlaces: [], recursos: [] }), new Date(), false);

    await ownerDb().update(seoAudit).set({ linksTruncados: true }).where(eq(seoAudit.id, au!.id));
    const r = await gananciasRapidas(depsDe([]), ids0, () => AHORA, true, true);
    expect(r.ganancias).toMatchObject({ rastreoIncompleto: true, rastreoAntiguo: true, rastreoError: false });
    expect(r.ganancias?.vistas["oportunidades-enlaces-internos"]).toMatchObject({ total: 0, filas: [], fiable: false });

    const sin = await gananciasRapidas(depsDe([]), ids0, () => AHORA, true, false);
    expect(sin.ganancias?.rastreoFecha).toBeNull();

    await ownerDb().update(seoAudit).set({ linksTruncados: false }).where(eq(seoAudit.id, au!.id));
    const ok = await gananciasRapidas(depsDe([]), ids0, () => AHORA, true, true);
    expect(ok.ganancias?.rastreoIncompleto).toBe(false);
    expect(ok.ganancias?.vistas["oportunidades-enlaces-internos"].filas.map((x) => x.clave)).toEqual(["guia"]);
    expect(ok.ganancias?.vistas["oportunidades-enlaces-internos"].descartadas).toBe(1);

    const roto = { ...depsDe([]), getData: (w: string) => ({ ...depsDe([]).getData(w), crawler: { enlacesEntrantes: async () => { throw new Error("boom"); } } }) } as unknown as InformeDeps;
    const rr = await gananciasRapidas(roto, ids0, () => AHORA, true, true);
    expect(rr.estado).toBe("ok");
    expect(rr.ganancias).toMatchObject({ rastreoError: true });
    expect(rr.ganancias?.vistas["riesgos-de-canibalizacion"].sinCalcular).not.toBe(true);
  });
});

describe("vistas que cruzan con el rastreo", () => {
  const D = "https://ejemplo.com";
  const pag = (ruta: string, estado: number | null, entrantes = 0, destino: string | null = null) => ({ url: `${D}${ruta}`, estado, destino, entrantes, canonica: "propia" });
  const con = (paginas: ReturnType<typeof pag>[], gsc: FilaCruda[], incompleto = false) => {
    const l = lecturas({ actual: [], previo: [] });
    l.paginas = { actual: gsc, previo: [], actualTruncado: false, previoTruncado: false };
    l.rastreo = { paginas, incompleto };
    return calcularGanancias(l);
  };

  it("fallos de rastreo: 4xx y 5xx con 10 impresiones o más; sin respuesta no cuenta", () => {
    const r = con(
      [pag("/a", 404), pag("/b", 500), pag("/c", null), pag("/d", 404), pag("/ok", 200)],
      [f(`${D}/a`, 1, 10, 5), f(`${D}/b`, 0, 50, 7), f(`${D}/c`, 0, 9, 7), f(`${D}/d`, 0, 3, 7), f(`${D}/ok`, 9, 900, 2)],
    );
    expect(r["fallos-de-rastreo"].filas.map((x) => [x.clave, x.codigo])).toEqual([[`${D}/b`, 500], [`${D}/a`, 404]]);
    expect(r["fallos-de-rastreo"]).toMatchObject({ total: 2, fiable: true });
  });

  it("fallos de rastreo: 401, 403 y 429 responden (bloqueo o límite) y el estado nulo es desconocido", () => {
    const r = con(
      [pag("/p", 401), pag("/q", 403), pag("/r", 429), pag("/s", null), pag("/t", 410)],
      [f(`${D}/p`, 0, 90, 5), f(`${D}/q`, 0, 90, 5), f(`${D}/r`, 0, 90, 5), f(`${D}/s`, 0, 90, 5), f(`${D}/t`, 0, 90, 5)],
    );
    expect(r["fallos-de-rastreo"].filas.map((x) => x.codigo)).toEqual([410]);
  });

  it("las tres vistas no repiten una URL que el rastreo trae en dos variantes", () => {
    const gsc = [f(`${D}/a`, 0, 50, 5)];
    const fallos = con([pag("/a", 404), { ...pag("/a", 404), url: "http://www.ejemplo.com/a/" }], gsc);
    expect(fallos["fallos-de-rastreo"]).toMatchObject({ total: 1 });
    expect(fallos["fallos-de-rastreo"].filas[0]?.impresiones).toBe(50);
    const redir = con([pag("/b", 301, 5), { ...pag("/b", 301, 5), url: "http://www.ejemplo.com/b" }], []);
    expect(redir["redirecciones-desperdiciadas"].total).toBe(1);
    const variantes = Array.from({ length: 10 }, (_, i) => pag(`/tienda?c=${i}`, 200));
    const dup = variantes.map((v) => ({ ...v, url: v.url.replace("https://", "http://www.") }));
    const t = con([...variantes, ...dup], [f(`${D}/tienda?c=1`, 0, 40, 6)]);
    expect(t["trampas-de-rastreo"].filas[0]).toMatchObject({ variantes: 10, impresiones: 40 });
  });

  it("trampas: un valor no numérico de p o page no es paginación y las mayúsculas de la ruta se conservan", () => {
    const noNum = Array.from({ length: 30 }, (_, i) => pag(`/x?page=todo${i}`, 200));
    expect(con(noNum, [])["trampas-de-rastreo"].filas.map((x) => x.variantes)).toEqual([30]);
    const numericas = Array.from({ length: 29 }, (_, i) => pag(`/y?p=${i + 1}`, 200));
    expect(con(numericas, [])["trampas-de-rastreo"].total).toBe(0);
    const mixtas = [...Array.from({ length: 10 }, (_, i) => pag(`/Tienda?c=${i}`, 200)), ...Array.from({ length: 9 }, (_, i) => pag(`/tienda?c=${i}`, 200))];
    expect(con(mixtas, [])["trampas-de-rastreo"].filas.map((x) => [x.clave, x.variantes])).toEqual([[`${D}/Tienda`, 10]]);
  });

  it("trampas: el recuento no queda marcado como incompleto por el truncado de Search Console", () => {
    const l = lecturas({ actual: [], previo: [] });
    l.paginas = { actual: [], previo: [], actualTruncado: true, previoTruncado: false };
    l.rastreo = { paginas: Array.from({ length: 10 }, (_, i) => pag(`/t?c=${i}`, 200)), incompleto: false };
    const r = calcularGanancias(l);
    expect(r["trampas-de-rastreo"]).toMatchObject({ total: 1, incompleto: false });
    expect(r["fallos-de-rastreo"].incompleto).toBe(true);
  });

  it("fallos de rastreo: casa la URL sin esquema, sin www y sin barra final", () => {
    const r = con([pag("/a/", 404)], [f("http://www.ejemplo.com/a", 0, 20, 5)]);
    expect(r["fallos-de-rastreo"].total).toBe(1);
  });

  it("redirecciones desperdiciadas: 3 enlaces internos o 10 impresiones bastan", () => {
    const r = con(
      [pag("/viejo", 301, 0, `${D}/nuevo`), pag("/enlazada", 302, 3, `${D}/x`), pag("/uno", 301, 2, `${D}/z`), pag("/muda", 301, 0, `${D}/y`), pag("/dos-hundred", 200, 9)],
      [f(`${D}/viejo`, 0, 10, 4), f(`${D}/muda`, 0, 9, 4)],
    );
    expect(r["redirecciones-desperdiciadas"].filas.map((x) => [x.clave, x.destino])).toEqual([[`${D}/viejo`, `${D}/nuevo`], [`${D}/enlazada`, `${D}/x`]]);
  });

  it("trampas de rastreo: 10 variantes con parámetros o 30 paginadas por ruta", () => {
    const filtros = Array.from({ length: 10 }, (_, i) => pag(`/tienda?color=${i}`, 200));
    const pocas = Array.from({ length: 9 }, (_, i) => pag(`/blog?orden=${i}`, 200));
    const paginadas = Array.from({ length: 30 }, (_, i) => pag(`/noticias/page/${i + 2}`, 200));
    const casi = Array.from({ length: 29 }, (_, i) => pag(`/otra?page=${i + 2}`, 200));
    const r = con([...filtros, ...pocas, ...paginadas, ...casi, pag("/tienda", 200)], [f(`${D}/tienda?color=1`, 2, 40, 6)]);
    expect(r["trampas-de-rastreo"].filas.map((x) => [x.clave, x.variantes])).toEqual([[`${D}/noticias`, 30], [`${D}/tienda`, 10]]);
    expect(r["trampas-de-rastreo"].filas.find((x) => x.clave === `${D}/tienda`)?.impresiones).toBe(40);
  });

  it("un rastreo truncado no lista nada, la ausencia de rastreo se explica y sin pedirlo no se calcula", () => {
    const trunc = con([pag("/a", 404)], [f(`${D}/a`, 0, 50, 5)], true);
    for (const v of ["fallos-de-rastreo", "trampas-de-rastreo", "redirecciones-desperdiciadas"] as const) expect(trunc[v]).toMatchObject({ total: 0, fiable: false, incompleto: true });
    const l = lecturas({ actual: [], previo: [] });
    const sin = calcularGanancias({ ...l, rastreo: null });
    expect(sin["fallos-de-rastreo"].sinRastreo).toBe(true);
    expect(calcularGanancias(l)["fallos-de-rastreo"].sinCalcular).toBe(true);
  });
});
