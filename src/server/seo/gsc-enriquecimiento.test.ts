import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, webDb } from "../db/test/helpers";
import { consultasDeOverview, referenciaEnriquecimiento } from "../sources/dataforseo/enriquecer";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { ConsultaDesconocidaError, EnriquecimientoSinGuardarError } from "../ui/ui-errors";
import type { ConsultaEnriquecida } from "../sources/dataforseo/enriquecer";
import { ENRIQUECIMIENTO_VIGENCIA_MS, enriquecerWeb, guardarEnriquecimientos, leerEnriquecimientos, normalizarConsulta, vaciarPendientesEnriquecer, type DepsEnriquecer } from "./gsc-enriquecimiento";

closeDatabasesAfterAll();

describe("enriquecer consultas de Search Console", () => {
  it("la referencia no depende del orden de las consultas y cambia con el día o la web", () => {
    const a = referenciaEnriquecimiento("web-1", ["b", "a"], "2026-12-11");
    expect(referenciaEnriquecimiento("web-1", ["a", "b"], "2026-12-11")).toBe(a);
    expect(referenciaEnriquecimiento("web-1", ["a", "b"], "2026-12-12")).not.toBe(a);
    expect(referenciaEnriquecimiento("web-2", ["a", "b"], "2026-12-11")).not.toBe(a);
  });

  it("interpreta keyword_overview y descarta ítems sin palabra o mal formados", () => {
    const filas = consultasDeOverview([
      {
        items: [
          { keyword: "  Zapatos de Piel ", keyword_info: { search_volume: 1900, cpc: 0.42, competition: 0.3 }, keyword_properties: { keyword_difficulty: 37.6 }, search_intent_info: { main_intent: "commercial" } },
          { keyword: "", keyword_info: { search_volume: 5 } },
          { keyword_info: { search_volume: 7 } },
          "basura",
        ],
      },
      null,
    ]);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ keyword: "zapatos de piel", volume: 1900, cpc: 0.42, keywordDifficulty: 38, intent: "commercial" });
  });

  it("guarda con el rol web, lo lee dentro de su vigencia y no lo cruza entre espacios", async () => {
    const s = await seedSpaceWithSite();
    const otra = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    const t0 = new Date("2026-12-10T10:00:00Z");
    await guardarEnriquecimientos(webDb(), ids, [{ keyword: "zapatos", volume: 100, cpc: 1.5, keywordDifficulty: 20, competition: 0.5, intent: "commercial" }], t0);
    const vigente = await leerEnriquecimientos(webDb(), ids, ["zapatos"], new Date(t0.getTime() + 1000));
    expect(vigente.get("zapatos")).toMatchObject({ volumen: 100, cpc: 1.5, dificultad: 20, intencion: "commercial" });
    expect((await leerEnriquecimientos(webDb(), ids, ["zapatos"], new Date(t0.getTime() + ENRIQUECIMIENTO_VIGENCIA_MS + 1000))).size).toBe(0);
    expect((await leerEnriquecimientos(webDb(), { workspaceId: otra.workspaceId, siteId: otra.site.id }, ["zapatos"], t0)).size).toBe(0);
  });

  it("solo el panel enriquece: ni la API REST ni el MCP importan el enriquecedor", () => {
    const culpables: string[] = [];
    const recorrer = (carpeta: string) => {
      for (const e of readdirSync(carpeta, { withFileTypes: true })) {
        const ruta = join(carpeta, e.name);
        if (e.isDirectory()) recorrer(ruta);
        else if (/\.(ts|tsx)$/.test(e.name) && !e.name.endsWith(".test.ts") && /enriquecer|gsc-enriquecimiento/.test(readFileSync(ruta, "utf8"))) culpables.push(ruta.replace(process.cwd() + "/", ""));
      }
    };
    recorrer(join(process.cwd(), "src/server"));
    // Fuera del panel (`ui`), de la capa de datos del informe y del propio cliente, nadie lo toca.
    const permitidos = /^src\/server\/(ui\/search-console-functions|ui\/ui-errors|seo\/gsc-informe|seo\/gsc-enriquecimiento|sources\/dataforseo\/enriquecer)\.ts$/;
    expect(culpables.filter((c) => !permitidos.test(c))).toEqual([]);
  });
});

describe("enriquecerWeb", () => {
  const fila = (keyword: string, volume: number | null): ConsultaEnriquecida => ({ keyword, volume, cpc: 1, keywordDifficulty: 10, competition: 0.2, intent: "commercial" });
  const logger = { error: () => undefined, warn: () => undefined };
  const t0 = new Date("2026-12-10T10:00:00Z");

  /** Doble del enriquecedor de DataForSEO: cuenta llamadas y cobra un coste fijo por lote. */
  function montar(respuesta: (consultas: readonly string[]) => ConsultaEnriquecida[], db = webDb()) {
    const estado = { llamadas: 0, limite: 0, pedidas: [] as string[][] };
    const deps: DepsEnriquecer = {
      db,
      logger,
      ahora: () => t0,
      consumirLimite: async () => {
        estado.limite++;
      },
      enriquecer: async (_scope, consultas) => {
        estado.llamadas++;
        estado.pedidas.push([...consultas]);
        return { filas: respuesta(consultas), costeUsd: 0.02 };
      },
    };
    return { estado, deps };
  }

  it("rechaza consultas que no están en la caché de la web y no gasta nada", async () => {
    vaciarPendientesEnriquecer();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    const { estado, deps } = montar(() => []);
    const conocidas = new Map([["zapatos", "zapatos"]]);
    await expect(enriquecerWeb(deps, ids, ["zapatos", "algo inventado"], conocidas, "2026-12-10")).rejects.toBeInstanceOf(ConsultaDesconocidaError);
    expect(estado.llamadas).toBe(0);
    expect(estado.limite).toBe(0);
  });

  it("registra las consultas sin datos para no repagarlas y cuenta coste y sin datos", async () => {
    vaciarPendientesEnriquecer();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    const { estado, deps } = montar((c) => c.filter((x) => x === "zapatos").map((x) => fila(x, 100)));
    const conocidas = new Map([["zapatos", "zapatos"], ["rareza", "rareza"]]);
    const r = await enriquecerWeb(deps, ids, ["zapatos", "rareza"], conocidas, "2026-12-10");
    expect(r).toEqual({ enriquecidas: 1, sinDatos: 1, costeUsd: 0.02 });
    // Segunda vez, aunque sea otro día: lo vigente (también la fila sin datos) no se vuelve a pedir ni cobrar.
    const otra = await enriquecerWeb(deps, ids, ["zapatos", "rareza"], conocidas, "2026-12-11");
    expect(otra).toEqual({ enriquecidas: 0, sinDatos: 0, costeUsd: 0 });
    expect(estado.llamadas).toBe(1);
    expect(estado.limite).toBe(1);
    const guardadas = await leerEnriquecimientos(webDb(), ids, ["zapatos", "rareza"], t0);
    expect(guardadas.get("rareza")).toMatchObject({ volumen: null });
  });

  it("casa lo devuelto por la palabra normalizada y guarda con la consulta original (mayúsculas y tildes)", async () => {
    vaciarPendientesEnriquecer();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    const original = "Zapatos de Piel Cordón";
    const { deps } = montar(() => [fila("zapatos de piel cordon", 70)]);
    const conocidas = new Map([[normalizarConsulta(original), original]]);
    const r = await enriquecerWeb(deps, ids, [original], conocidas, "2026-12-10");
    expect(r.enriquecidas).toBe(1);
    expect((await leerEnriquecimientos(webDb(), ids, [original], t0)).get(original)).toMatchObject({ volumen: 70 });
  });

  it("si el guardado falla tras el cobro lo dice con el coste y el reintento guarda sin volver a cobrar", async () => {
    vaciarPendientesEnriquecer();
    const s = await seedSpaceWithSite();
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    let romper = true;
    const real = webDb();
    const dbRota = new Proxy(real, {
      get(objetivo, propiedad, receptor) {
        if (propiedad === "transaction" && romper) return () => Promise.reject(new Error("base de datos caída"));
        return Reflect.get(objetivo, propiedad, receptor);
      },
    });
    const { estado, deps } = montar((c) => c.map((x) => fila(x, 5)), dbRota as typeof real);
    const conocidas = new Map([["zapatos", "zapatos"]]);
    await expect(enriquecerWeb(deps, ids, ["zapatos"], conocidas, "2026-12-10")).rejects.toBeInstanceOf(EnriquecimientoSinGuardarError);
    expect(estado.llamadas).toBe(1);
    romper = false;
    const r = await enriquecerWeb(deps, ids, ["zapatos"], conocidas, "2026-12-10");
    expect(r).toMatchObject({ enriquecidas: 1, costeUsd: 0.02 });
    expect(estado.llamadas).toBe(1); // no se vuelve a cobrar
    expect((await leerEnriquecimientos(webDb(), ids, ["zapatos"], t0)).get("zapatos")).toMatchObject({ volumen: 5 });
  });
});

describe("puertas de enriquecerConsultas", () => {
  it("exige escritura (sesión, permiso y módulo encendido) y una cuenta de DataForSEO antes de tocar nada que gaste", () => {
    const fuente = readFileSync(join(process.cwd(), "src/server/ui/search-console-functions.ts"), "utf8");
    const cuerpo = fuente.slice(fuente.indexOf("export const enriquecerConsultas"));
    const orden = ["entradaEnriquecerConsultas.parse(", "await escritura(", "cuentaDataforseoLista(", "consultasConocidas(", "enriquecerWeb("].map((marca) => cuerpo.indexOf(marca));
    expect(orden.every((i) => i >= 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
    // El límite por usuario solo se consume dentro de `enriquecerWeb`, justo antes de gastar.
    expect(cuerpo.indexOf("consumirLimite")).toBeGreaterThan(orden[3] ?? 0);
  });
});
