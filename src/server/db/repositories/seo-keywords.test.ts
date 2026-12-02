import { describe, expect, it } from "vitest";
import { SEO_MAX_ACTIVE_KEYWORDS } from "../../../shared/seo";
import { seoKeywordInputSchema, seoKeywordsBulkSchema } from "../../../shared/seo-schema";
import { closeDatabasesAfterAll } from "../test/helpers";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { SiteNotFoundError } from "../errors";

closeDatabasesAfterAll();

describe("alta de palabras clave en bloque", () => {
  it("normaliza, ignora duplicados con aviso por línea y deja líneas vacías fuera", async () => {
    const { data, site } = await seedSpaceWithSite();
    const r = await data.seoKeywords.addMany(site.id, "  Zapatos   Rojos \n\nzapatos rojos\nbotas\n" + "x".repeat(201));
    expect(r.map((l) => [l.line, l.status])).toEqual([
      [1, "añadida"],
      [3, "duplicada"],
      [4, "añadida"],
      [5, "invalida"],
    ]);
    const lista = await data.seo.listKeywords(site.id);
    expect(lista.map((k) => k.keyword)).toEqual(["botas", "zapatos rojos"]);
    expect(lista[0]).toMatchObject({ locationCode: 2724, languageCode: "es", device: "movil", active: true });
  });

  it("respeta el tope de activas y reactiva las desactivadas sin borrar", async () => {
    const { data, site } = await seedSpaceWithSite();
    const texto = Array.from({ length: SEO_MAX_ACTIVE_KEYWORDS + 2 }, (_, i) => `palabra ${i}`).join("\n");
    const r = await data.seoKeywords.addMany(site.id, texto);
    expect(r.filter((l) => l.status === "añadida")).toHaveLength(SEO_MAX_ACTIVE_KEYWORDS);
    expect(r.filter((l) => l.status === "tope")).toHaveLength(2);
    const [primera] = await data.seo.listKeywords(site.id);
    await data.seo.deactivateKeyword(primera!.id);
    const otra = await data.seoKeywords.addMany(site.id, `${primera!.keyword}\nPalabra 101`);
    expect(otra.map((l) => l.status)).toEqual(["reactivada", "tope"]);
    expect((await data.seo.listKeywords(site.id)).length).toBe(SEO_MAX_ACTIVE_KEYWORDS);
  });

  it("aísla espacios: una web de otro espacio no existe y las listas no se mezclan", async () => {
    const a = await seedSpaceWithSite();
    const b = await seedSpaceWithSite();
    await a.data.seoKeywords.addMany(a.site.id, "solo de a");
    await expect(b.data.seoKeywords.addMany(a.site.id, "intruso")).rejects.toBeInstanceOf(SiteNotFoundError);
    expect(await b.data.seo.listKeywords(a.site.id)).toEqual([]);
    expect(await b.data.seo.listKeywords(b.site.id)).toEqual([]);
  });

  it("el esquema deja el error junto al campo", () => {
    const vacio = seoKeywordInputSchema.safeParse({ siteId: crypto.randomUUID(), keyword: "  " });
    expect(vacio.success).toBe(false);
    expect(vacio.error?.issues[0]?.path).toEqual(["keyword"]);
    const largo = seoKeywordsBulkSchema.safeParse({ siteId: crypto.randomUUID(), texto: "a".repeat(40_001) });
    expect(largo.error?.issues[0]?.path).toEqual(["texto"]);
  });
});
