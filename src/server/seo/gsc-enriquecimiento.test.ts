import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, webDb } from "../db/test/helpers";
import { consultasDeOverview, referenciaEnriquecimiento } from "../sources/dataforseo/enriquecer";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { ENRIQUECIMIENTO_VIGENCIA_MS, guardarEnriquecimientos, leerEnriquecimientos } from "./gsc-enriquecimiento";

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
    const permitidos = /^src\/server\/(ui\/search-console-functions|seo\/gsc-informe|seo\/gsc-enriquecimiento|sources\/dataforseo\/enriquecer)\.ts$/;
    expect(culpables.filter((c) => !permitidos.test(c))).toEqual([]);
  });
});
