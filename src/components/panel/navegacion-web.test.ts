import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ModuleName } from "@/shared/modules";
import { EQUIVALENCIAS, destinosVisibles, entradasConfiguracion, entradasWeb, seccionEquivalente, type ReglasWeb } from "./navegacion-web";

const todos = new Set<ModuleName>(["seo", "analiticas", "campanas"]);
const gestor: ReglasWeb = { gestor: true, permisos: [], activos: todos };
const claves = (r: ReglasWeb) => entradasWeb(r).flatMap((g) => g.entradas.map((e) => e.clave));

describe("entradasWeb", () => {
  it("el gestor con todos los módulos ve 8 grupos y 24 entradas en orden, una fila por ruta", () => {
    const grupos = entradasWeb(gestor);
    expect(grupos.map((g) => g.titulo)).toEqual([null, "Rastreador", "Buscar", "Analytics", "Disponibilidad", "Contenido", "Marketing", "Seguimiento"]);
    const lista = claves(gestor);
    expect(lista).toEqual([
      "resumen", "asesor",
      "seo-resumen", "seo-auditoria", "seo-problemas", "rastreador-paginas", "rastreador-enlaces", "rastreador-imagenes",
      "seo-search-console", "seo-ganancias-rapidas", "seo-palabras-clave", "seo-investigacion", "seo-indexacion", "seo-competidores", "seo-backlinks", "seo-visibilidad-ia",
      "analiticas", "trafico-ia-bots", "etiquetas",
      "uptime", "core-web-vitals", "informes", "campanas",
      "alertas", "objetivos", "anotaciones", "historial",
    ]);
    const destinos = entradasWeb(gestor).flatMap((g) => g.entradas.map((e) => e.to));
    expect(new Set(destinos).size).toBe(destinos.length);
  });

  it("los grupos con título llevan icono y las entradas sueltas también", () => {
    for (const g of entradasWeb(gestor)) {
      if (g.titulo) expect(g.icono, g.clave).toBeDefined();
      else for (const e of g.entradas) expect(e.icono, e.clave).toBeDefined();
    }
  });

  it("el gestor con SEO apagado conserva Analytics, Contenido, Marketing y Seguimiento sin Disponibilidad", () => {
    const r = { ...gestor, activos: new Set<ModuleName>(["analiticas", "campanas"]) };
    expect(entradasWeb(r).map((g) => g.titulo)).toEqual([null, "Analytics", "Contenido", "Marketing", "Seguimiento"]);
  });

  it("con el módulo seo apagado desaparecen el grupo SEO y el Asesor del gestor", () => {
    const r = { ...gestor, activos: new Set<ModuleName>(["analiticas", "campanas"]) };
    expect(entradasWeb(r).map((g) => g.titulo)).not.toContain("Rastreador");
    expect(claves(r)).not.toContain("asesor");
  });

  it("el colaborador con permiso asesor lo sigue viendo con seo apagado", () => {
    const r: ReglasWeb = { gestor: false, permisos: ["asesor"], activos: new Set<ModuleName>() };
    expect(claves(r)).toEqual(["asesor"]);
  });

  it("apagar analiticas o campanas oculta sus entradas", () => {
    expect(claves({ ...gestor, activos: new Set<ModuleName>(["seo"]) })).not.toEqual(expect.arrayContaining(["analiticas", "alertas", "campanas"]));
  });

  it("colaborador solo con informes, solo con historial y sin permisos", () => {
    expect(claves({ gestor: false, permisos: ["informes"], activos: todos })).toEqual(["informes"]);
    expect(claves({ gestor: false, permisos: ["historial"], activos: todos })).toEqual(["historial"]);
    expect(entradasWeb({ gestor: false, permisos: [], activos: todos })).toEqual([]);
  });

  it("el colaborador con informes e historial ve Historial antes que Informes", () => {
    expect(claves({ gestor: false, permisos: ["asesor", "informes", "historial"], activos: todos })).toEqual(["asesor", "historial", "informes"]);
  });

  it("activos null deja todo visible", () => {
    expect(claves({ ...gestor, activos: null })).toHaveLength(27);
  });

  it("marca como exactas Resumen, Resumen SEO y Analítica web (que tiene una pantalla hija)", () => {
    const exactas = entradasWeb(gestor).flatMap((g) => g.entradas).filter((e) => e.exacta).map((e) => e.clave);
    expect(exactas).toEqual(["resumen", "seo-resumen", "analiticas"]);
  });

  it("la configuración solo es para el gestor", () => {
    expect(entradasConfiguracion({ gestor: true }).map((e) => e.clave)).toEqual(["conexiones", "modulos", "colaboradores", "uptime", "rastreador", "exclusiones", "consumo"]);
    expect(entradasConfiguracion({ gestor: false })).toEqual([]);
  });
});

describe("destinos de las entradas", () => {
  it("cada `to` de entradasWeb, entradasConfiguracion y EQUIVALENCIAS existe en el árbol de rutas", () => {
    const arbol = readFileSync(new URL("../../routeTree.gen.ts", import.meta.url), "utf8");
    const bloque = arbol.slice(arbol.indexOf("export interface FileRoutesByTo"), arbol.indexOf("export interface FileRoutesById"));
    const rutas = new Set([...bloque.matchAll(/^\s{2}'([^']+)':/gm)].map((m) => m[1]));
    expect(rutas.size).toBeGreaterThan(25);
    const destinos = [
      ...entradasWeb({ ...gestor, activos: null }).flatMap((g) => g.entradas.map((e) => e.to)),
      ...entradasConfiguracion({ gestor: true }).map((e) => e.to),
      ...Object.values(EQUIVALENCIAS).map((e) => e.to),
    ];
    expect(destinos.filter((to) => !rutas.has(to))).toEqual([]);
  });
});

describe("seccionEquivalente", () => {
  const visibles = destinosVisibles(gestor);

  it("hay una fila por cada ruta de la web en routeTree.gen.ts", () => {
    const arbol = readFileSync(new URL("../../routeTree.gen.ts", import.meta.url), "utf8");
    const ids = [...arbol.matchAll(/^\s{4}'(\/_panel\/webs\/\$webId[^']*)': \{/gm)].map((m) => m[1] ?? "");
    expect(ids.length).toBeGreaterThan(25);
    expect(ids.filter((id) => !(id in EQUIVALENCIAS))).toEqual([]);
    expect(Object.keys(EQUIVALENCIAS).filter((id) => !ids.includes(id))).toEqual([]);
  });

  it("toda equivalencia del gestor lleva a una sección que él ve", () => {
    for (const [id, eq] of Object.entries(EQUIVALENCIAS)) {
      expect(seccionEquivalente(id, visibles), id).toBe(eq.to);
    }
  });

  it("las rutas con parámetro anidado suben a su listado", () => {
    expect(seccionEquivalente("/_panel/webs/$webId/asesor/planes/$planId", visibles)).toBe("/webs/$webId/asesor");
    expect(seccionEquivalente("/_panel/webs/$webId/informes/$informeId", visibles)).toBe("/webs/$webId/informes");
    expect(seccionEquivalente("/_panel/webs/$webId/informes/nuevo", visibles)).toBe("/webs/$webId/informes");
    expect(seccionEquivalente("/_panel/webs/$webId/seo/auditoria/$auditId", visibles)).toBe("/webs/$webId/seo/auditoria");
    expect(seccionEquivalente("/_panel/webs/$webId/campanas/campana/$plataforma/$campanaId", visibles)).toBe("/webs/$webId/campanas");
  });

  it("conserva seo/problemas y las subvistas de campañas", () => {
    expect(seccionEquivalente("/_panel/webs/$webId/seo/problemas", visibles)).toBe("/webs/$webId/seo/problemas");
    expect(seccionEquivalente("/_panel/webs/$webId/campanas/$plataforma", visibles)).toBe("/webs/$webId/campanas/$plataforma");
    expect(seccionEquivalente("/_panel/webs/$webId/campanas/cuentas", visibles)).toBe("/webs/$webId/campanas/cuentas");
  });

  it("si la sección no es visible cae en la primera visible", () => {
    const sinSeo = destinosVisibles({ ...gestor, activos: new Set<ModuleName>(["analiticas", "campanas"]) });
    expect(seccionEquivalente("/_panel/webs/$webId/seo/problemas", sinSeo)).toBe("/webs/$webId/descripcion-general");
    const soloInformes = destinosVisibles({ gestor: false, permisos: ["informes"], activos: todos });
    expect(seccionEquivalente("/_panel/webs/$webId/historial", soloInformes)).toBe("/webs/$webId/informes");
  });

  it("un colaborador sin permiso de informes no cae en Informes", () => {
    const v = destinosVisibles({ gestor: false, permisos: ["historial"], activos: todos });
    expect(seccionEquivalente("/_panel/webs/$webId/informes", v)).toBe("/webs/$webId/historial");
  });

  it("routeId desconocido o sin entradas visibles cae en el Resumen", () => {
    expect(seccionEquivalente("/_panel/otra", visibles)).toBe("/webs/$webId/descripcion-general");
    expect(seccionEquivalente("/_panel/otra", [])).toBe("/webs/$webId/descripcion-general");
  });
});
