import { describe, expect, it } from "vitest";
import { seoAudit } from "../schema/seo";
import { ownerDb, webDb, workerDb } from "../test/helpers";
import { montarSeo } from "../../sources/dataforseo/test-support";
import { FILTRO_POR_REGLA, construirComparativa } from "../../seo/audit-compare";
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

  it("guarda con qué alcance se lanzó cada rastreo para poder avisar de que no son comparables", async () => {
    const m = await montarSeo({ fixtures: {} });
    const [a] = await ownerDb().insert(seoAudit).values({ workspaceId: m.workspaceId, siteId: m.site.id, maxPages: 500, javascript: true, status: "terminada", finishedAt: new Date(), healthScore: 50, pagesCrawled: 480 }).returning({ id: seoAudit.id });
    const l = await createSeoCrawlerRepository(webDb(), m.workspaceId).comparativa.leer(m.site.id, a!.id);
    expect(l.historico[0]).toMatchObject({ paginas: 480, maxPaginas: 500, javascript: true });
  });

  it("solo se enlaza una regla a su lista cuando la cifra y el total de la lista coinciden en un rastreo realista", async () => {
    const m = await montarSeo({ fixtures: {} });
    const largo = "t".repeat(80);
    const desc = "d".repeat(100);
    const flags = (...codigos: string[]) => Object.fromEntries(codigos.map((c) => [c, true]));
    const html = (n: number, estado: number, meta: Record<string, unknown>, checks: Record<string, boolean>) => ({ url: `${D}/q${n}`, resource_type: "html", status_code: estado, checks, meta, page_timing: { duration_time: 100 }, click_depth: 1 });
    const buena = { title: "Título de longitud correcta para la prueba", description: desc, htags: { h1: ["a"] } };
    const paginas = [
      html(1, 200, { ...buena, title: "" }, flags("no_title")),
      html(2, 200, { ...buena, title: largo }, flags("title_too_long")),
      html(3, 200, { ...buena, title: "ab" }, flags("title_too_short")),
      html(4, 200, { ...buena, title: "Mismo título duplicado en dos páginas", description: "Misma descripción duplicada ".repeat(4) }, flags("duplicate_title", "duplicate_description")),
      html(5, 200, { ...buena, title: "Mismo título duplicado en dos páginas", description: "Misma descripción duplicada ".repeat(4) }, flags("duplicate_title", "duplicate_description")),
      html(6, 200, { ...buena, description: "", htags: {} }, flags("no_description", "no_h1_title")),
      // Una página con error y sin metadatos: el proveedor la marca en las reglas de contenido y la lista solo mira las que responden bien.
      html(7, 404, { title: "", description: "", htags: {} }, flags("is_4xx_code", "no_title", "no_description", "no_h1_title")),
      html(8, 500, { ...buena }, flags("is_5xx_code")),
    ];
    const [a] = await ownerDb().insert(seoAudit).values({ workspaceId: m.workspaceId, siteId: m.site.id, maxPages: 10, status: "terminada", finishedAt: new Date(), healthScore: 50, pagesCrawled: paginas.length }).returning({ id: seoAudit.id });
    const ids = { workspaceId: m.workspaceId, siteId: m.site.id, auditId: a!.id };
    const imagen = { type: "image", page_from: `${D}/q2`, page_to: `${D}/i.png` };
    await guardarDetalleRastreo(workerDb(), ids, construirDetalle({ ids, dominio: "tienda.es", paginas, enlaces: [imagen], recursos: [] }), new Date(), false);
    const repo = createSeoCrawlerRepository(webDb(), m.workspaceId);
    const lectura = await repo.comparativa.leer(m.site.id, a!.id);
    const resumen = await repo.resumen(m.site.id, a!.id);
    const diferencias = Object.entries(FILTRO_POR_REGLA)
      .map(([regla, filtro]) => ({ regla, cifra: lectura.actual.find((c) => c.checkCode === regla)?.count ?? 0, total: resumen.recuentos.paginas[filtro] ?? 0 }))
      .filter((x) => x.cifra !== x.total);
    expect(diferencias).toEqual([]);
  });
});
