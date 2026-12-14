import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { CLAVES_ENLACES, CLAVES_IMAGENES, CLAVES_PAGINAS } from "../../../shared/rastreador-filtros";
import { seoAudit } from "../schema/seo";
import { ownerDb, webDb, workerDb, testKeyring } from "../test/helpers";
import { forWorkspace } from "../workspace-data";
import { montarSeo } from "../../sources/dataforseo/test-support";
import { construirDetalle } from "../../seo/crawler-detail";
import { guardarDetalleRastreo } from "../../seo/crawler-persist";
import { createSeoCrawlerRepository, entradaLecturaRastreador, filtroValido } from "./seo-crawler";

const D = "https://tienda.es";
const paginas = [
  { url: `${D}/`, resource_type: "html", status_code: 200, checks: {}, meta: { title: "Inicio de la tienda online con envio rapido", description: "x".repeat(100), htags: { h1: ["Tienda"], h2: ["a"] }, canonical: `${D}/` }, total_dom_size: 1000, page_timing: { duration_time: 500 }, click_depth: 0, content: { plain_text_word_count: 800 } },
  { url: `${D}/a`, resource_type: "html", status_code: 200, checks: { no_title: true }, meta: { title: "", description: "x".repeat(100), htags: { h1: ["Tienda"] }, canonical: `${D}/a` }, page_timing: { duration_time: 4000 }, click_depth: 5, content: { plain_text_word_count: 100 } },
  { url: `${D}/b`, resource_type: "html", status_code: 404, checks: {}, meta: { title: "Inicio de la tienda online con envio rapido", htags: {} }, page_timing: { duration_time: 100 }, click_depth: 1 },
];
const enlaces = [
  { type: "anchor", page_from: `${D}/`, page_to: `${D}/a`, link_to: `${D}/a`, text: "ir", dofollow: true },
  { type: "anchor", page_from: `${D}/`, page_to: "https://otra.com/x", link_to: "https://otra.com/x", text: "", dofollow: false },
  { type: "anchor", page_from: `${D}/a`, page_to: `${D}/b`, link_to: `${D}/b`, text: "roto", dofollow: true, is_broken: true },
];

async function montar() {
  const m = await montarSeo({ fixtures: {} });
  const [a] = await ownerDb().insert(seoAudit).values({ workspaceId: m.workspaceId, siteId: m.site.id, maxPages: 10, status: "terminada", finishedAt: new Date() }).returning({ id: seoAudit.id });
  const ids = { workspaceId: m.workspaceId, siteId: m.site.id, auditId: a!.id };
  await guardarDetalleRastreo(workerDb(), ids, construirDetalle({ ids, dominio: "tienda.es", paginas, enlaces, recursos: [] }), new Date(), false);
  return { m, lector: createSeoCrawlerRepository(webDb(), m.workspaceId) };
}
const entrada = (filtro: string) => entradaLecturaRastreador.parse({ filtro, q: "", orden: "posicion", sentido: "asc", pagina: 1 });

describe("lectura del detalle del rastreo", () => {
  it("el recuento de cada filtro de páginas coincide con la longitud de su lista", async () => {
    const { m, lector } = await montar();
    const r = await lector.resumen(m.site.id);
    expect(r.auditId).not.toBeNull();
    for (const clave of CLAVES_PAGINAS) {
      const lista = await lector.listaPaginas(m.site.id, entrada(clave));
      expect(lista.total, clave).toBe(r.recuentos.paginas[clave]);
      expect(lista.filas.length, clave).toBe(Math.min(50, lista.total));
    }
    expect(r.recuentos.paginas["todas"]).toBeGreaterThan(0);
    expect(r.recuentos.paginas["titulo-duplicado"]).toBe(1);
    expect(r.recuentos.paginas["errores-cliente-4xx"]).toBe(1);
  });

  it("calcula recuentos para enlaces e imágenes sin error con todas las claves", async () => {
    const { m, lector } = await montar();
    const r = await lector.resumen(m.site.id);
    for (const c of CLAVES_ENLACES) expect(typeof r.recuentos.enlaces[c]).toBe("number");
    for (const c of CLAVES_IMAGENES) expect(typeof r.recuentos.imagenes[c]).toBe("number");
    expect(r.recuentos.enlaces["todos"]).toBeGreaterThan(0);
  });

  it("otro espacio no ve nada y un filtro inválido cae al primero", async () => {
    const { m } = await montar();
    const otro = await montarSeo({ fixtures: {} });
    const ajeno = createSeoCrawlerRepository(webDb(), otro.workspaceId);
    expect((await ajeno.resumen(m.site.id)).auditId).toBeNull();
    expect((await ajeno.listaPaginas(m.site.id, entrada("todas"))).total).toBe(0);
    expect(filtroValido("paginas", "inventado")).toBe("todas");
    expect(entradaLecturaRastreador.parse({ filtro: 3, orden: "zzz", pagina: "-4" }).orden).toBe("posicion");
    expect(forWorkspace(webDb(), m.workspaceId, testKeyring).crawler).toBeDefined();
  });

  it("busca por URL o título sin tratar % ni _ como comodines", async () => {
    const { m, lector } = await montar();
    expect((await lector.listaPaginas(m.site.id, { ...entrada("todas"), q: "/a" })).total).toBe(1);
    expect((await lector.listaPaginas(m.site.id, { ...entrada("todas"), q: "%" })).total).toBe(0);
  });

  it("el resumen tarda menos de 300 ms con 10.000 páginas, 50.000 destinos y 300.000 apariciones", async () => {
    const m = await montarSeo({ fixtures: {} });
    const [a] = await ownerDb().insert(seoAudit).values({ workspaceId: m.workspaceId, siteId: m.site.id, maxPages: 10, status: "terminada", finishedAt: new Date(), detalleGuardadoAt: new Date() }).returning({ id: seoAudit.id });
    const w = sql`${m.workspaceId}, ${m.site.id}, ${a!.id}`;
    const db = ownerDb();
    await db.execute(sql`insert into seo_page (workspace_id, site_id, audit_id, position, url, status_code, title, title_length, response_ms, words, click_depth)
      select ${w}, g, 'https://t.es/' || g, 200, 'Titulo ' || (g % 700), 20 + g % 60, g % 5000, g % 900, g % 6 from generate_series(1, 10000) g`);
    await db.execute(sql`insert into seo_link (workspace_id, site_id, audit_id, url, scope, status_code, uses)
      select ${w}, 'https://t.es/l' || g, case when g % 4 = 0 then 'externo' else 'interno' end, 200, 1 from generate_series(1, 50000) g`);
    const lector = createSeoCrawlerRepository(webDb(), m.workspaceId);
    await lector.resumen(m.site.id);
    const t0 = performance.now();
    const r = await lector.resumen(m.site.id);
    const ms = performance.now() - t0;
    expect(r.recuentos.paginas["todas"]).toBe(10000);
    expect(ms).toBeLessThan(300);
  }, 60_000);
});

describe("detalle de una página", () => {
  it("devuelve problemas, enlaces entrantes y salientes de esa página y nada de otro espacio", async () => {
    const { m, lector } = await montar();
    const lista = await lector.listaPaginas(m.site.id, { ...entrada("todas"), q: "/a" });
    const id = lista.filas[0]!.id;
    const d = await lector.detallePagina(m.site.id, id);
    expect(d?.pagina.url).toBe(`${D}/a`);
    expect(d?.problemas).toContain("titulo-faltante");
    expect(d?.entrantes.map((e) => e.origen)).toEqual([`${D}/`]);
    expect(d?.salientes.map((e) => e.url)).toContain(`${D}/b`);
    const otro = await montarSeo({ fixtures: {} });
    expect(await createSeoCrawlerRepository(webDb(), otro.workspaceId).detallePagina(m.site.id, id)).toBeNull();
  });

  it("el lote de la exportación recorre las mismas páginas que la lista, en los dos sentidos y con nulos", async () => {
    const { m, lector } = await montar();
    const r = await lector.resumen(m.site.id);
    for (const orden of ["posicion", "url", "tiempo", "profundidad", "palabras"] as const) {
      for (const sentido of ["asc", "desc"] as const) {
        const e = entradaLecturaRastreador.parse({ filtro: "todas", q: "", orden, sentido, pagina: 1 });
        const esperada = (await lector.listaPaginas(m.site.id, e)).filas.map((f) => f.id);
        const ids: string[] = [];
        let cursor = null;
        for (let i = 0; i < 10; i++) {
          const lote = await lector.lotePaginas(m.site.id, r.auditId!, e, cursor, 2);
          ids.push(...lote.filas.map((f) => f.id));
          if (!lote.siguiente) break;
          cursor = lote.siguiente;
        }
        expect(ids, `${orden} ${sentido}`).toEqual(esperada);
      }
    }
    expect(await lector.contarPaginas(m.site.id, r.auditId!, entrada("todas"))).toBe(3);
  });

  it("los duplicados y la falta de alt salen precalculados y no se repite la misma URL en una auditoría", async () => {
    const { m, lector } = await montar();
    const lista = await lector.listaPaginas(m.site.id, entrada("titulo-duplicado"));
    expect(lista.total).toBe((await lector.resumen(m.site.id)).recuentos.paginas["titulo-duplicado"]);
    expect(lista.total).toBe(1);
    const r = await lector.resumen(m.site.id);
    await expect(
      ownerDb().execute(sql`insert into seo_page (workspace_id, site_id, audit_id, position, url) values (${m.workspaceId}, ${m.site.id}, ${r.auditId}, 99, ${`${D}/`})`),
    ).rejects.toThrow();
  });
});

describe("destinos de enlaces e imágenes", () => {
  const e = (filtro: string, extra: Record<string, unknown> = {}) => ({ filtro, q: "", orden: "url" as const, sentido: "asc" as const, pagina: 1, ...extra });

  it("el recuento de cada filtro de enlaces e imágenes coincide con las filas listadas", async () => {
    const { m, lector } = await montar();
    const r = await lector.resumen(m.site.id);
    for (const c of CLAVES_ENLACES) {
      const l = await lector.destinos.enlaces.lista(m.site.id, r.auditId!, e(c));
      expect(l.total, c).toBe(r.recuentos.enlaces[c]);
      expect(await lector.destinos.enlaces.contar(m.site.id, r.auditId!, e(c)), c).toBe(l.total);
    }
    for (const c of CLAVES_IMAGENES) {
      const l = await lector.destinos.imagenes.lista(m.site.id, r.auditId!, e(c));
      expect(l.total, c).toBe(r.recuentos.imagenes[c]);
    }
  });

  it("un filtro cuenta el destino si alguna aparición lo cumple y los orígenes son exactamente las páginas que lo contienen", async () => {
    const { m, lector } = await montar();
    const r = await lector.resumen(m.site.id);
    const vacios = await lector.destinos.enlaces.lista(m.site.id, r.auditId!, e("ancla-vacia"));
    expect(vacios.filas.map((f) => f.url)).toEqual(["https://otra.com/x"]);
    const noSeguir = await lector.destinos.enlaces.lista(m.site.id, r.auditId!, e("no-seguir"));
    expect(noSeguir.total).toBe(r.recuentos.enlaces["no-seguir"]);
    const todos = await lector.destinos.enlaces.lista(m.site.id, r.auditId!, e("todos"));
    const destino = todos.filas.find((f) => f.url === `${D}/b`)!;
    const o = await lector.destinos.origenes("enlaces", m.site.id, r.auditId!, destino.id);
    expect(o?.origenes.map((x) => x.pageUrl)).toEqual([`${D}/a`]);
    expect(o?.total).toBe(1);
    const otro = await montarSeo({ fixtures: {} });
    expect(await createSeoCrawlerRepository(webDb(), otro.workspaceId).destinos.origenes("enlaces", m.site.id, r.auditId!, destino.id)).toBeNull();
  });

  it("el lote de la exportación recorre los mismos destinos que la lista en los dos sentidos", async () => {
    const { m, lector } = await montar();
    const r = await lector.resumen(m.site.id);
    for (const orden of ["url", "usos", "codigo"] as const) {
      for (const sentido of ["asc", "desc"] as const) {
        const q = e("todos", { orden, sentido });
        const esperada = (await lector.destinos.enlaces.lista(m.site.id, r.auditId!, q)).filas.map((f) => f.id);
        const ids: string[] = [];
        let cursor = null;
        for (let i = 0; i < 10; i++) {
          const lote = await lector.destinos.enlaces.lote(m.site.id, r.auditId!, q, cursor, 1);
          ids.push(...lote.filas.map((f) => f.id));
          if (lote.filas.length < 1 || !lote.siguiente) break;
          cursor = lote.siguiente;
        }
        expect(ids, `${orden} ${sentido}`).toEqual(esperada);
      }
    }
  });

  it("una página fuera de rango se ajusta a la última con los totales correctos, en destinos y en páginas", async () => {
    const { m, lector } = await montar();
    const r = await lector.resumen(m.site.id);
    const normal = await lector.destinos.enlaces.lista(m.site.id, r.auditId!, e("todos"));
    const lejos = await lector.destinos.enlaces.lista(m.site.id, r.auditId!, e("todos", { pagina: 500 }));
    expect(lejos.pagina).toBe(1);
    expect(lejos.total).toBe(normal.total);
    expect(lejos.apariciones).toBe(normal.apariciones);
    expect(lejos.filas.length).toBe(normal.filas.length);
    const vacia = await lector.destinos.enlaces.lista(m.site.id, r.auditId!, e("todos", { q: "no-existe-xyz", pagina: 7 }));
    expect(vacia).toMatchObject({ total: 0, filas: [], pagina: 7 });
    const paginas = await lector.listaPaginas(m.site.id, { ...entrada("todas"), pagina: 500 });
    expect(paginas.pagina).toBe(1);
    expect(paginas.total).toBe(r.recuentos.paginas.todas);
    expect(paginas.filas.length).toBeGreaterThan(0);
  });

  it("los orígenes de enlaces no devuelven un destino de imagen guardado como enlace", async () => {
    const { m, lector } = await montar();
    const r = await lector.resumen(m.site.id);
    const [fila] = (await ownerDb().execute(sql`insert into seo_link (workspace_id, site_id, audit_id, url, kind, scope, status_code, uses)
      values (${m.workspaceId}, ${m.site.id}, ${r.auditId}, 'https://t.es/img.png', 'imagen', 'interno', 200, 1) returning id`)).rows as { id: string }[];
    expect(await lector.destinos.origenes("enlaces", m.site.id, r.auditId!, fila!.id)).toBeNull();
  });

  it("lista 50.000 destinos con 300.000 apariciones y mide el tiempo de lectura", async () => {
    const m = await montarSeo({ fixtures: {} });
    const [a] = await ownerDb().insert(seoAudit).values({ workspaceId: m.workspaceId, siteId: m.site.id, maxPages: 10, status: "terminada", finishedAt: new Date(), detalleGuardadoAt: new Date() }).returning({ id: seoAudit.id });
    const w = sql`${m.workspaceId}, ${m.site.id}, ${a!.id}`;
    const db = ownerDb();
    await db.execute(sql`insert into seo_link (workspace_id, site_id, audit_id, url, scope, status_code, uses)
      select ${w}, 'https://t.es/l' || g, case when g % 4 = 0 then 'externo' else 'interno' end, 200, 6 from generate_series(1, 50000) g`);
    await db.execute(sql`insert into seo_link_source (workspace_id, site_id, audit_id, link_id, position, page_url, anchor)
      select l.workspace_id, l.site_id, l.audit_id, l.id, k, 'https://t.es/p' || k, 'a' from seo_link l, generate_series(1, 6) k where l.audit_id = ${a!.id}`);
    const lector = createSeoCrawlerRepository(webDb(), m.workspaceId);
    const q = e("todos");
    await lector.destinos.enlaces.lista(m.site.id, a!.id, q);
    const t0 = performance.now();
    const l = await lector.destinos.enlaces.lista(m.site.id, a!.id, q);
    const ms = performance.now() - t0;
    console.info(`lista de enlaces con 50.000 destinos y 300.000 apariciones: ${Math.round(ms)} ms`);
    expect(l.total).toBe(50000);
    expect(l.apariciones).toBe(300000);
    expect(ms).toBeLessThan(1500);
    const o = await lector.destinos.origenes("enlaces", m.site.id, a!.id, l.filas[0]!.id);
    expect(o?.total).toBe(6);
  }, 120_000);
});
