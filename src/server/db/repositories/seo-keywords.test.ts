import { describe, expect, it } from "vitest";
import { SEO_MAX_ACTIVE_KEYWORDS } from "../../../shared/seo";
import { seoKeywordInputSchema, seoKeywordsBulkSchema } from "../../../shared/seo-schema";
import { closeDatabasesAfterAll, ownerDb } from "../test/helpers";
import { seoKeyword } from "../schema/seo";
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
    expect(lista[0]).toMatchObject({ locationCode: 2724, languageCode: "es", device: "escritorio", active: true });
  });

  it("una palabra insertada sin dispositivo se guarda como escritorio por defecto de la columna", async () => {
    const { site, workspaceId } = await seedSpaceWithSite();
    const [fila] = await ownerDb().insert(seoKeyword).values({ workspaceId, siteId: site.id, keyword: "sin dispositivo" }).returning({ device: seoKeyword.device });
    expect(fila!.device).toBe("escritorio");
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

  it("activar el segundo dispositivo crea la hermana una sola vez y respeta el tope de palabras", async () => {
    const { data, site } = await seedSpaceWithSite();
    await data.seoKeywords.addMany(site.id, "botas");
    const [base] = await data.seo.listKeywords(site.id);
    const movil = await data.seo.activateDevice(site.id, base!.id, "movil");
    expect(movil).toMatchObject({ keyword: "botas", device: "movil", active: true });
    const otra = await data.seo.activateDevice(site.id, base!.id, "movil");
    expect(otra?.id).toBe(movil?.id);
    expect((await data.seo.listKeywords(site.id)).map((k) => k.device).sort()).toEqual(["escritorio", "movil"]);
  });

  it("la activación y la baja en bloque solo alcanzan las palabras del espacio", async () => {
    const a = await seedSpaceWithSite();
    const b = await seedSpaceWithSite();
    await a.data.seoKeywords.addMany(a.site.id, "solo de a\notra de a");
    const ids = (await a.data.seo.listKeywords(a.site.id)).map((k) => k.id);
    expect(await b.data.seo.activateDevice(b.site.id, ids[0]!, "movil")).toBeNull();
    expect(await b.data.seo.keywordsByIds(b.site.id, ids)).toEqual([]);
    expect(await b.data.seo.deactivateKeywords(b.site.id, ids)).toBe(0);
    expect(await a.data.seo.deactivateKeywords(a.site.id, ids)).toBe(2);
    expect((await a.data.seo.listKeywords(a.site.id)).every((k) => !k.active)).toBe(true);
  });

  it("el esquema deja el error junto al campo", () => {
    const vacio = seoKeywordInputSchema.safeParse({ siteId: crypto.randomUUID(), keyword: "  " });
    expect(vacio.success).toBe(false);
    expect(vacio.error?.issues[0]?.path).toEqual(["keyword"]);
    const largo = seoKeywordsBulkSchema.safeParse({ siteId: crypto.randomUUID(), texto: "a".repeat(40_001) });
    expect(largo.error?.issues[0]?.path).toEqual(["texto"]);
  });
});
