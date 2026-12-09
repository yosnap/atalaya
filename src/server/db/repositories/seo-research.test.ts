import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { montarSeo } from "../../sources/dataforseo/test-support";
import { ownerDb } from "../test/helpers";
import { seoKeywordResearch } from "../schema/seo";
import { SEO_RESEARCH_BATCH_MAX, SEO_RESEARCH_MAX_ROWS_PER_SITE } from "../../../shared/seo";

const fila = (i: number) => ({ keyword: `palabra ${i}`, volume: i, competition: 0.5, cpc: 1.5, source: "labs.keyword_suggestions" });
const filas = (desde: number, hasta: number) => Array.from({ length: hasta - desde }, (_, i) => fila(desde + i));

describe("repositorio de investigaciones", () => {
  it("guarda un lote, lo lista como run y lee sus filas con la fecha en Date", async () => {
    const s = await montarSeo();
    const runId = crypto.randomUUID();
    await s.data.seoResearch.guardarInvestigacion({ siteId: s.site.id, runId, seed: "fontanero zaragoza", filas: filas(0, 3) });
    const { runs, total } = await s.data.seoResearch.listarRuns(s.site.id, 1);
    expect(total).toBe(1);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ runId, seed: "fontanero zaragoza", filas: 3 });
    expect(runs[0]!.researchedAt).toBeInstanceOf(Date);
    const lista = await s.data.seoResearch.listarFilas(runId, s.site.id);
    expect(lista).toHaveLength(3);
    // Orden por volumen descendente.
    expect(lista.map((f) => f.volume)).toEqual([2, 1, 0]);
  });

  it("un lote vacío no escribe nada y uno que pasa del máximo se rechaza", async () => {
    const s = await montarSeo();
    await s.data.seoResearch.guardarInvestigacion({ siteId: s.site.id, runId: crypto.randomUUID(), seed: "x", filas: [] });
    expect((await s.data.seoResearch.listarRuns(s.site.id, 1)).total).toBe(0);
    await expect(s.data.seoResearch.guardarInvestigacion({ siteId: s.site.id, runId: crypto.randomUUID(), seed: "x", filas: filas(0, SEO_RESEARCH_BATCH_MAX + 1) })).rejects.toThrow(RangeError);
  });

  it("el histórico se poda a las 500 filas más recientes de la web", async () => {
    const s = await montarSeo();
    // Tres lotes de 200 con fechas distintas: deben quedar las 500 más recientes.
    const base = Date.now();
    for (let lote = 0; lote < 3; lote++) {
      await s.data.seoResearch.guardarInvestigacion({
        siteId: s.site.id,
        runId: crypto.randomUUID(),
        seed: `semilla ${lote}`,
        researchedAt: new Date(base + lote * 60_000),
        filas: filas(lote * 200, lote * 200 + 200),
      });
    }
    const todas = await s.data.seoResearch.listarRuns(s.site.id, 1);
    expect(todas.total).toBe(3);
    const filasWeb = await ownerDb().select().from(seoKeywordResearch).where(and(eq(seoKeywordResearch.siteId, s.site.id)));
    expect(filasWeb).toHaveLength(SEO_RESEARCH_MAX_ROWS_PER_SITE);
    // Sobreviven las 500 más recientes: el lote 2 completo, el lote 1 completo y la mitad del lote 0.
    const porSemilla = new Map<string, number>();
    for (const f of filasWeb) porSemilla.set(f.seed, (porSemilla.get(f.seed) ?? 0) + 1);
    expect(porSemilla.get("semilla 0")).toBe(100);
    expect(porSemilla.get("semilla 1")).toBe(200);
    expect(porSemilla.get("semilla 2")).toBe(200);
  });

  it("obtenerFila y marcarPromovida respetan la web y no pisan una promoción previa", async () => {
    const s = await montarSeo();
    const otra = await montarSeo();
    const runId = crypto.randomUUID();
    await s.data.seoResearch.guardarInvestigacion({ siteId: s.site.id, runId, seed: "x", filas: filas(0, 1) });
    const [fila] = await s.data.seoResearch.listarFilas(runId, s.site.id);
    expect(await s.data.seoResearch.obtenerFila(fila!.id, otra.site.id)).toBeNull();
    expect(await s.data.seoResearch.obtenerFila(fila!.id, s.site.id)).not.toBeNull();
    const keyword = await s.data.seoKeywords.addMany(s.site.id, fila!.keyword);
    expect(keyword[0]!.status).toBe("añadida");
    const palabra = await s.data.seoKeywords.buscarPorKeyword(s.site.id, fila!.keyword);
    await s.data.seoResearch.marcarPromovida(fila!.id, palabra!.id);
    const despues = await s.data.seoResearch.obtenerFila(fila!.id, s.site.id);
    expect(despues!.promotedKeywordId).toBe(palabra!.id);
  });
});