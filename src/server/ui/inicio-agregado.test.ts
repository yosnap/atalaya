import { describe, expect, it } from "vitest";
import type { WorkspaceData } from "../db";
import type { Freshness } from "../sync/freshness";
import { construirInicio, leerInicio } from "./inicio-agregado";

const frescura = (estado: Freshness["estado"]): Freshness => ({ estado, ultimoDia: "2026-12-05", ultimaLecturaOk: new Date("2026-12-06T03:00:00Z") });
const conteo = (valores: Partial<Record<"critica" | "alta" | "media" | "baja", number>>) => ({
  critica: valores.critica ?? 0,
  alta: valores.alta ?? 0,
  media: valores.media ?? 0,
  baja: valores.baja ?? 0,
});

const web = (id: string, name = id, updatedAt = new Date(0)) => ({ id, name, domain: `${id}.es`, updatedAt });

describe("construirInicio", () => {
  it("cuenta webs con datos y sin fuentes, sin ver y problemas por gravedad", () => {
    const inicio = construirInicio({
      rol: "owner",
      webs: [web("a", "Tienda"), web("b", "Clínica")],
      modulosPorWeb: new Map([["a", ["seo", "analiticas"]]]),
      modulosEspacio: new Set(["seo", "analiticas", "campanas"]),
      sinVerPorWeb: new Map([["a", 4], ["b", 3]]),
      frescura: new Map<string, Record<string, Freshness>>([
        ["a", { ga4: frescura("al_dia"), search_console: frescura("desfasado") }],
        ["b", {}],
      ]),
      seo: new Map([["a", conteo({ critica: 2, alta: 3 })]]),
      cambios: [],
      informes: [],
      lecturas: new Map([["a", new Date("2026-12-06T03:02:00Z")]]),
    });

    expect(inicio.webs).toEqual({ total: 2, conDatos: 1, sinFuentes: 1 });
    expect(inicio.sinVer).toBe(7);
    expect(inicio.seo.total).toBe(5);
    expect(inicio.seo.websConProblemas).toBe(1);
    expect(inicio.seo.porGravedad.critica).toBe(2);
    expect(inicio.puedeGestionar).toBe(true);
  });

  it("un módulo apagado en el espacio saca sus fuentes de la portada", () => {
    const sinSeo = construirInicio({
      rol: "owner",
      webs: [web("a")],
      modulosPorWeb: new Map([["a", ["seo", "analiticas"]]]),
      // SEO apagado en el espacio: aunque la web lo tenga encendido, no cuenta.
      modulosEspacio: new Set(["analiticas"]),
      sinVerPorWeb: new Map(),
      frescura: new Map([["a", { search_console: frescura("error"), ga4: frescura("al_dia") }]]),
      seo: new Map(),
      cambios: [],
      informes: [],
      lecturas: new Map(),
    });

    expect(sinSeo.fuentes.map((f) => f.plataforma)).toEqual(["ga4"]);
  });

  it("un módulo apagado en la web saca sus fuentes del estado y de la lista", () => {
    const inicio = construirInicio({
      rol: "owner",
      webs: [web("a")],
      // SEO apagado en la web: aunque el espacio lo tenga encendido, su fuente no cuenta.
      modulosPorWeb: new Map([["a", ["analiticas"]]]),
      modulosEspacio: new Set(["seo", "analiticas"]),
      sinVerPorWeb: new Map(),
      frescura: new Map([["a", { ga4: frescura("al_dia"), search_console: frescura("error") }]]),
      seo: new Map(),
      cambios: [],
      informes: [],
      lecturas: new Map(),
    });

    expect(inicio.websRecientes[0]?.estado).toBe("al_dia");
    expect(inicio.fuentes.map((f) => f.plataforma)).toEqual(["ga4"]);
  });

  it("GTM no entra en el estado de las fuentes ni en el de la web", () => {
    const inicio = construirInicio({
      rol: "owner",
      webs: [web("a")],
      modulosPorWeb: new Map([["a", ["analiticas"]]]),
      modulosEspacio: new Set(["analiticas"]),
      sinVerPorWeb: new Map(),
      frescura: new Map([["a", { ga4: frescura("al_dia"), gtm: frescura("sin_datos") }]]),
      seo: new Map(),
      cambios: [],
      informes: [],
      lecturas: new Map(),
    });

    expect(inicio.fuentes.map((f) => f.plataforma)).toEqual(["ga4"]);
    expect(inicio.websRecientes[0]?.estado).toBe("al_dia");
  });

  it("una fuente que no está en el catálogo no se cuenta ni se muestra", () => {
    const inicio = construirInicio({
      rol: "owner",
      webs: [web("a")],
      modulosPorWeb: new Map([["a", ["analiticas"]]]),
      modulosEspacio: new Set(["analiticas"]),
      sinVerPorWeb: new Map(),
      frescura: new Map([["a", { ga4: frescura("al_dia"), ads_heredada: frescura("error") }]]),
      seo: new Map(),
      cambios: [],
      informes: [],
      lecturas: new Map(),
    });

    expect(inicio.fuentes.map((f) => f.plataforma)).toEqual(["ga4"]);
    expect(inicio.websRecientes[0]?.estado).toBe("al_dia");
  });

  it("una web sin módulos encendidos no aporta fuentes aunque tenga conexiones", () => {
    const inicio = construirInicio({
      rol: "owner",
      webs: [web("a")],
      modulosPorWeb: new Map([["a", []]]),
      modulosEspacio: new Set(["analiticas"]),
      sinVerPorWeb: new Map(),
      frescura: new Map([["a", { ga4: frescura("desfasado") }]]),
      seo: new Map(),
      cambios: [],
      informes: [],
      lecturas: new Map(),
    });

    expect(inicio.fuentes).toEqual([]);
    expect(inicio.webs).toEqual({ total: 1, conDatos: 0, sinFuentes: 1 });
  });

  it("los cambios resuelven el módulo en la interfaz: el contrato solo lleva source y code", () => {
    const inicio = construirInicio({
      rol: "member",
      webs: [web("a", "Tienda Brisa")],
      modulosPorWeb: new Map(),
      modulosEspacio: new Set(),
      sinVerPorWeb: new Map(),
      frescura: new Map(),
      seo: new Map(),
      cambios: [
        { id: "e1", siteId: "a", siteName: "Tienda Brisa", source: "search_console", code: "umbral_superado", createdAt: new Date("2026-12-06T03:00:00Z") },
      ],
      informes: [],
      lecturas: new Map(),
    });

    expect(inicio.cambios[0]).toMatchObject({ web: "Tienda Brisa", source: "search_console", code: "umbral_superado", cuando: "2026-12-06T03:00:00.000Z" });
    expect(inicio.puedeGestionar).toBe(false);
    expect(inicio.cambios[0]).not.toHaveProperty("modulo");
    expect(inicio.cambios[0]).not.toHaveProperty("titulo");
  });

  it("el próximo envío es el más cercano y se ignora un informe pausado", () => {
    const inicio = construirInicio({
      rol: "owner",
      webs: [web("a", "Tienda"), web("b", "Clínica")],
      modulosPorWeb: new Map(),
      modulosEspacio: new Set(),
      sinVerPorWeb: new Map(),
      frescura: new Map(),
      seo: new Map(),
      cambios: [],
      informes: [
        { siteId: "a", name: "Mensual", active: true, nextSendAt: new Date("2026-12-20T08:00:00Z") },
        { siteId: "b", name: "Semanal", active: true, nextSendAt: new Date("2026-12-08T09:00:00Z") },
        { siteId: "a", name: "Pausado", active: false, nextSendAt: new Date("2026-12-07T09:00:00Z") },
      ],
      lecturas: new Map(),
    });

    expect(inicio.proximoEnvio).toEqual({ web: "Clínica", informe: "Semanal", cuando: "2026-12-08T09:00:00.000Z" });
  });

  it("la tabla de la portada enseña las cinco webs con el último cambio más reciente", () => {
    const webs = Array.from({ length: 7 }, (_, i) => web(`w${i}`, `w${i}`, new Date(`2026-12-0${i + 1}T03:00:00Z`)));
    const lecturas = new Map();
    const inicio = construirInicio({
      rol: "owner",
      webs,
      modulosPorWeb: new Map(),
      modulosEspacio: new Set(),
      sinVerPorWeb: new Map(),
      frescura: new Map(),
      seo: new Map(),
      cambios: [],
      informes: [],
      lecturas,
    });

    expect(inicio.websRecientes).toHaveLength(5);
    expect(inicio.websRecientes.map((w) => w.id)).toEqual(["w6", "w5", "w4", "w3", "w2"]);
  });
});

describe("leerInicio", () => {
  /** Doble mínimo de `WorkspaceData` que cuenta consultas y responde con datos de dos espacios distintos. */
  function doble(webs: Array<{ id: string; name: string; domain: string }>) {
    const llamadas: string[] = [];
    const contar = (nombre: string) => {
      llamadas.push(nombre);
    };
    const data = {
      sites: { list: async () => (contar("sites.list"), webs) },
      modules: {
        listActiveBySite: async () => (contar("modules.listActiveBySite"), new Map(webs.map((w) => [w.id, ["seo", "analiticas"]]))),
        listEnabledForWorkspace: async () => (contar("modules.listEnabledForWorkspace"), new Set(["seo", "analiticas"])),
      },
      alerts: {
        events: {
          countUnseenBySite: async () => (contar("alerts.countUnseenBySite"), new Map()),
          listRecentByWorkspace: async () => (contar("alerts.listRecentByWorkspace"), []),
        },
      },
      seoIssues: { openCountsBySite: async () => (contar("seo.openCountsBySite"), new Map()) },
      reports: { listAll: async () => (contar("reports.listAll"), []) },
      metrics: {
        lastLoadedBySite: async () => (contar("metrics.lastLoadedBySite"), new Map()),
        lastDayBySites: async () => (contar("metrics.lastDayBySites"), new Map()),
      },
      // Frescura batcheada: dos consultas para todas las webs.
      connections: { list: async () => (contar("connections.list"), []) },
    };
    return { data: data as unknown as WorkspaceData, llamadas, contar };
  }

  it("el número de consultas no depende del número de webs", async () => {
    const una = doble([web("a")]);
    await leerInicio(una.data, "owner", new Date("2026-12-06T10:00:00Z"));
    const cinco = doble([web("a"), web("b"), web("c"), web("d"), web("e")]);
    await leerInicio(cinco.data, "owner", new Date("2026-12-06T10:00:00Z"));

    expect(cinco.llamadas.sort()).toEqual(una.llamadas.sort());
    // Frescura: una consulta de conexiones y una de últimos días para todas las webs.
    expect(cinco.llamadas.filter((l) => l === "connections.list")).toHaveLength(1);
    expect(cinco.llamadas.filter((l) => l.startsWith("seo.openCounts"))).toHaveLength(1);
  });

  it("no consulta problemas de las webs con el módulo SEO apagado", async () => {
    const llamadas: string[][] = [];
    const data = {
      sites: { list: async () => [web("a"), web("b")] },
      modules: {
        listActiveBySite: async () => new Map([["a", ["seo"]], ["b", ["analiticas"]]]),
        listEnabledForWorkspace: async () => new Set(["seo", "analiticas"]),
      },
      alerts: { events: { countUnseenBySite: async () => new Map(), listRecentByWorkspace: async () => [] } },
      seoIssues: {
        openCountsBySite: async (ids: string[]) => {
          llamadas.push(ids);
          return new Map();
        },
      },
      reports: { listAll: async () => [] },
      metrics: { lastLoadedBySite: async () => new Map(), lastDayBySites: async () => new Map() },
      connections: { list: async () => [] },
    } as unknown as WorkspaceData;

    await leerInicio(data, "owner", new Date("2026-12-06T10:00:00Z"));
    expect(llamadas).toEqual([["a"]]);
  });

  it("sin webs no falla y devuelve la portada vacía", async () => {
    const vacio = doble([]);
    const inicio = await leerInicio(vacio.data, "owner", new Date("2026-12-06T10:00:00Z"));
    expect(inicio.webs).toEqual({ total: 0, conDatos: 0, sinFuentes: 0 });
    expect(inicio.seo.total).toBe(0);
    expect(inicio.proximoEnvio).toBeNull();
  });
});
