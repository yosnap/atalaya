import { describe, expect, it } from "vitest";
import { seoAudit } from "../schema/seo";
import { ownerDb, webDb, workerDb } from "../test/helpers";
import { montarSeo } from "../../sources/dataforseo/test-support";
import { construirComparativa } from "../../seo/audit-compare";
import { construirDetalle } from "../../seo/crawler-detail";
import { guardarDetalleRastreo } from "../../seo/crawler-persist";
import { createSeoCrawlerRepository } from "./seo-crawler";

const D = "https://tienda.es";
const pagina = (n: number, checks: Record<string, boolean>) => ({ url: `${D}/p${n}`, resource_type: "html", status_code: 200, checks, meta: { title: "", htags: {} }, page_timing: { duration_time: 100 }, click_depth: 1 });

async function auditoria(m: Awaited<ReturnType<typeof montarSeo>>, dias: number, paginas: ReturnType<typeof pagina>[], score: number) {
  const [a] = await ownerDb().insert(seoAudit).values({ workspaceId: m.workspaceId, siteId: m.site.id, maxPages: 10, status: "terminada", finishedAt: new Date(Date.now() - dias * 86_400_000), healthScore: score, pagesCrawled: paginas.length }).returning({ id: seoAudit.id });
  const ids = { workspaceId: m.workspaceId, siteId: m.site.id, auditId: a!.id };
  await guardarDetalleRastreo(workerDb(), ids, construirDetalle({ ids, dominio: "tienda.es", paginas, enlaces: [], recursos: [] }), new Date(), false);
  return a!.id;
}

describe("lectura de la comparativa", () => {
  it("compara el rastreo elegido con el terminado anterior y la primera auditoría no tiene comparativa", async () => {
    const m = await montarSeo({ fixtures: {} });
    const primera = await auditoria(m, 2, [pagina(1, { no_title: true }), pagina(2, {})], 60);
    const segunda = await auditoria(m, 1, [pagina(1, { no_title: true }), pagina(2, { no_title: true }), pagina(3, { no_title: true })], 70);
    const lector = createSeoCrawlerRepository(webDb(), m.workspaceId).comparativa;

    const l2 = await lector.leer(m.site.id, segunda);
    expect(l2.anteriorId).toBe(primera);
    expect(l2.historico.map((h) => h.healthScore)).toEqual([60, 70]);
    const c2 = construirComparativa(segunda, l2.anteriorId, l2.actual, l2.anterior);
    expect(c2.comparable).toBe(true);
    expect(c2.reglas.find((r) => r.code === "no_title")).toMatchObject({ actual: 3, anterior: 1, delta: 2 });

    const l1 = await lector.leer(m.site.id, primera);
    expect(l1.anteriorId).toBeNull();
    expect(construirComparativa(primera, l1.anteriorId, l1.actual, l1.anterior).comparable).toBe(false);
  });

  it("otro espacio no lee auditorías ni recuentos ajenos", async () => {
    const m = await montarSeo({ fixtures: {} });
    const id = await auditoria(m, 1, [pagina(1, { no_title: true })], 50);
    const otro = await montarSeo({ fixtures: {} });
    const l = await createSeoCrawlerRepository(webDb(), otro.workspaceId).comparativa.leer(m.site.id, id);
    expect(l.historico).toEqual([]);
    expect(l.actual).toEqual([]);
  });

  it("lee con dos consultas sin importar cuántos rastreos haya", async () => {
    const m = await montarSeo({ fixtures: {} });
    let ultima = "";
    for (let i = 6; i >= 1; i--) ultima = await auditoria(m, i, [pagina(i, { no_title: true })], 40 + i);
    const base = webDb();
    let consultas = 0;
    const contador = new Proxy(base, { get: (t, k, r) => (k === "execute" ? (...a: unknown[]) => { consultas += 1; return (t.execute as (...x: unknown[]) => unknown)(...a); } : Reflect.get(t, k, r)) });
    const l = await createSeoCrawlerRepository(contador, m.workspaceId).comparativa.leer(m.site.id, ultima);
    expect(l.historico).toHaveLength(6);
    expect(consultas).toBe(2);
  });
});
