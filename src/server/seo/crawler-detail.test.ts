import { describe, expect, it } from "vitest";
import { construirDetalle, TOPES_RASTREADOR } from "./crawler-detail";

const ids = { workspaceId: "w", siteId: "s", auditId: "a" };
const pagina = (url: string, extra: Record<string, unknown> = {}) => ({ url, resource_type: "html", status_code: 200, checks: {}, ...extra });
const enlace = (de: string, a: string, extra: Record<string, unknown> = {}) => ({ type: "anchor", page_from: de, page_to: a, ...extra });

describe("construirDetalle", () => {
  it("unifica destinos: un destino tiene el problema si alguna aparición lo tiene", () => {
    const d = construirDetalle({
      ids,
      dominio: "tienda.es",
      paginas: [pagina("https://tienda.es/")],
      enlaces: [enlace("https://tienda.es/", "https://tienda.es/x/", { is_broken: true, text: "" }), enlace("https://www.tienda.es/y", "https://tienda.es/x#a", { dofollow: false, text: "ver" })],
      recursos: [],
    });
    expect(d.enlaces).toHaveLength(1);
    expect(d.enlaces[0]).toMatchObject({ url: "https://tienda.es/x", uses: 2, isBroken: true, scope: "interno", nofollowUses: 1, emptyAnchorUses: 1, dofollow: true });
    expect(d.origenesEnlace.map((o) => o.pageUrl)).toEqual(["https://tienda.es/", "https://www.tienda.es/y"].map((u) => u.replace("://www.", "://www.")));
  });

  it("construye imágenes con recursos y enlaces de tipo imagen, y cuenta las que no tienen alt", () => {
    const d = construirDetalle({
      ids,
      dominio: "tienda.es",
      paginas: [],
      enlaces: [enlace("https://tienda.es/", "https://tienda.es/a.png", { type: "image", image_alt: "A" }), enlace("https://tienda.es/b", "https://tienda.es/a.png", { type: "image" })],
      recursos: [{ resource_type: "image", url: "https://tienda.es/a.png", status_code: 200, size: 500_000, meta: { original_width: 10, original_height: 20 } }, { resource_type: "script", url: "https://tienda.es/x.js", size: 5 }],
    });
    expect(d.imagenes).toHaveLength(1);
    expect(d.imagenes[0]).toMatchObject({ uses: 2, missingAltUses: 1, sizeBytes: 500_000, width: 10, height: 20, format: "png", isBroken: false });
  });

  it("solo guarda páginas HTML, cuenta las reglas y descarta filas inválidas sin lanzar", () => {
    const d = construirDetalle({
      ids,
      dominio: "tienda.es",
      paginas: [pagina("https://tienda.es/", { checks: { no_title: true, no_description: false } }), { resource_type: "image", url: "https://tienda.es/l.png" }, 7, { sin: "url" }],
      enlaces: [null, "x", {}],
      recursos: [undefined],
    });
    expect(d.paginas).toHaveLength(1);
    expect(d.conteos).toEqual([{ checkCode: "no_title", count: 1 }]);
  });

  it("limita el texto de fuera y lo trata como dato", () => {
    const d = construirDetalle({
      ids,
      dominio: "tienda.es",
      paginas: [pagina("https://tienda.es/", { meta: { title: `=HYPERLINK("x")${"t".repeat(900)}`, description: "d".repeat(3000), htags: { h1: ["a", "b"], h2: [] } } })],
      enlaces: [enlace("https://tienda.es/", "https://tienda.es/x", { text: "z".repeat(1000) })],
      recursos: [],
    });
    expect(d.paginas[0]!.title!.length).toBe(TOPES_RASTREADOR.titulo);
    expect(d.paginas[0]!.title!.startsWith("=HYPERLINK")).toBe(true);
    expect(d.paginas[0]!.description!.length).toBe(TOPES_RASTREADOR.descripcion);
    expect(d.paginas[0]).toMatchObject({ h1Count: 2, h2Count: 0 });
    expect(d.origenesEnlace[0]!.anchor!.length).toBe(TOPES_RASTREADOR.anchor);
  });

  it("ordena las apariciones por página de origen, sin depender del orden de llegada", () => {
    const enlaces = Array.from({ length: 6 }, (_, i) => enlace(`https://tienda.es/p${5 - i}`, "https://tienda.es/destino"));
    const a = construirDetalle({ ids, dominio: "tienda.es", paginas: [], enlaces, recursos: [] });
    expect(a.aparicionesTruncadas).toBe(false);
    expect(a.origenesEnlace.map((o) => o.pageUrl)).toEqual(["p0", "p1", "p2", "p3", "p4", "p5"].map((p) => `https://tienda.es/${p}`));
  });

  it("describe la canónica propia, ajena o ausente", () => {
    const d = construirDetalle({
      ids,
      dominio: "tienda.es",
      paginas: [pagina("https://tienda.es/a", { meta: { canonical: "https://tienda.es/a/" } }), pagina("https://tienda.es/b", { meta: { canonical: "https://tienda.es/otra" } }), pagina("https://tienda.es/c")],
      enlaces: [],
      recursos: [],
    });
    expect(d.paginas.map((p) => p.canonicalState)).toEqual(["propia", "otra", "ninguna"]);
  });

  it("precalcula duplicados por página y la falta de alt, y no repite una URL", () => {
    const meta = (title: string, h1: string, canonical = "https://tienda.es/c") => ({ title, description: "d", htags: { h1: [h1] }, canonical });
    const d = construirDetalle({
      ids,
      dominio: "tienda.es",
      paginas: [pagina("https://tienda.es/a", { meta: meta("Igual", "Uno") }), pagina("https://tienda.es/b", { meta: meta("Igual", "Dos") }), pagina("https://tienda.es/c/", { meta: meta("Otro", "Tres", "https://tienda.es/z") }), pagina("https://tienda.es/c", { meta: meta("Otro", "Tres") })],
      enlaces: [enlace("https://tienda.es/b", "https://tienda.es/i.png", { type: "image" })],
      recursos: [],
    });
    expect(d.paginas.map((p) => p.url).sort()).toEqual(["https://tienda.es/a", "https://tienda.es/b", "https://tienda.es/c"]);
    const por = (u: string) => d.paginas.find((p) => p.url === u)!;
    expect(por("https://tienda.es/a").dupTitle).toBe(2);
    expect(por("https://tienda.es/b").dupTitle).toBe(2);
    expect(por("https://tienda.es/c").dupTitle).toBe(1);
    expect(por("https://tienda.es/a").dupCanonical).toBe(2);
    expect(por("https://tienda.es/b").sinAlt).toBe(true);
    expect(por("https://tienda.es/a").sinAlt).toBe(false);
  });
});
