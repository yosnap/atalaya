import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { SEO_MAX_ACTIVE_KEYWORDS, normalizeKeyword } from "../../shared/seo";
import { SeoAuditInProgressError, SeoKeywordInvalidError, SeoKeywordLimitError } from "./repositories/seo";
import { seoAudit, seoIssue, seoKeyword, seoRank } from "./schema/seo";
import { closeDatabasesAfterAll, createWorkspace, expectPgError, ownerDb, uniqueDomain, webDb, workerDb } from "./test/helpers";

closeDatabasesAfterAll();

async function espacioConWeb() {
  const espacio = await createWorkspace();
  const web = await espacio.sites.create({ name: "Web", domain: uniqueDomain() });
  await espacio.seoFeatures.set(web.id, "auditoria", true);
  return { espacio, web };
}

describe("normalización de palabras clave", () => {
  it("pasa a minúsculas, colapsa espacios y rechaza vacías o largas", () => {
    expect(normalizeKeyword("  Zapatos   DE\tPiel \n")).toBe("zapatos de piel");
    expect(normalizeKeyword("   ")).toBeNull();
    expect(normalizeKeyword("a".repeat(201))).toBeNull();
  });
});

describe("palabras clave", () => {
  it("se añaden normalizadas, sin duplicar, y se desactivan sin borrarse", async () => {
    const { espacio, web } = await espacioConWeb();
    const a = await espacio.seo.addKeyword(web.id, "Zapatos  Rojos");
    const b = await espacio.seo.addKeyword(web.id, "zapatos rojos");
    expect(b.id).toBe(a.id);
    expect(a).toMatchObject({ keyword: "zapatos rojos", locationCode: 2724, languageCode: "es", device: "escritorio", active: true });
    expect(await espacio.seo.deactivateKeyword(a.id)).toBe(true);
    expect((await espacio.seo.listKeywords(web.id))[0]).toMatchObject({ active: false });
    await expect(espacio.seo.addKeyword(web.id, "  ")).rejects.toBeInstanceOf(SeoKeywordInvalidError);
  });

  it("respeta el tope de palabras activas por web", async () => {
    const { espacio, web } = await espacioConWeb();
    await ownerDb()
      .insert(seoKeyword)
      .values(Array.from({ length: SEO_MAX_ACTIVE_KEYWORDS }, (_, i) => ({ workspaceId: espacio.workspaceId, siteId: web.id, keyword: `palabra ${i}` })));
    await expect(espacio.seo.addKeyword(web.id, "una más")).rejects.toBeInstanceOf(SeoKeywordLimitError);
  });

  it("la clave foránea compuesta impide asociarlas a una web de otro espacio", async () => {
    const { web } = await espacioConWeb();
    const otro = await createWorkspace();
    await expectPgError(
      ownerDb().insert(seoKeyword).values({ workspaceId: otro.workspaceId, siteId: web.id, keyword: "cruce" }),
      "23503",
      "seo_keyword_site_fk",
    );
  });

  it("no repite una palabra con la misma ubicación, idioma y dispositivo", async () => {
    const { espacio, web } = await espacioConWeb();
    const fila = { workspaceId: espacio.workspaceId, siteId: web.id, keyword: "igual" };
    await ownerDb().insert(seoKeyword).values(fila);
    await expectPgError(ownerDb().insert(seoKeyword).values(fila), "23505", "seo_keyword_uq");
    await expectPgError(ownerDb().insert(seoKeyword).values({ ...fila, keyword: "dos\nlíneas" }), "23514", "seo_keyword_text_ck");
  });
});

describe("posiciones", () => {
  it("una por palabra y día, y la web no puede escribirlas", async () => {
    const { espacio, web } = await espacioConWeb();
    const palabra = await espacio.seo.addKeyword(web.id, "posicion");
    const fila = { workspaceId: espacio.workspaceId, siteId: web.id, keywordId: palabra.id, date: "2026-12-02", position: 4 };
    await workerDb().insert(seoRank).values(fila);
    await expectPgError(workerDb().insert(seoRank).values(fila), "23505", "seo_rank_keyword_date_uq");
    await expectPgError(workerDb().insert(seoRank).values({ ...fila, date: "2026-12-03", position: 101 }), "23514", "seo_rank_position_ck");
    await expectPgError(webDb().insert(seoRank).values({ ...fila, date: "2026-12-04" }), "42501");
  });

  it("el trabajador no puede asociar una palabra a otro espacio", async () => {
    const { espacio, web } = await espacioConWeb();
    const palabra = await espacio.seo.addKeyword(web.id, "ajena");
    const otro = await createWorkspace();
    const otraWeb = await otro.sites.create({ name: "Otra", domain: uniqueDomain() });
    await expectPgError(
      workerDb().insert(seoRank).values({ workspaceId: otro.workspaceId, siteId: otraWeb.id, keywordId: palabra.id, date: "2026-12-02" }),
      "23503",
      "seo_rank_keyword_fk",
    );
  });
});

describe("auditorías", () => {
  it("solo una en curso por web y se aplican los ajustes de la web", async () => {
    const { espacio, web } = await espacioConWeb();
    expect(await espacio.seo.getSiteSetting(web.id)).toEqual({ auditMode: "demanda", auditMaxPages: 500, auditJavascript: false });
    await espacio.seo.setSiteSetting(web.id, { auditMode: "mensual", auditMaxPages: 200, auditJavascript: true });
    const primera = await espacio.seo.requestAudit(web.id, null);
    expect(primera).toMatchObject({ status: "solicitada", maxPages: 200, javascript: true });
    await expect(espacio.seo.requestAudit(web.id, null)).rejects.toBeInstanceOf(SeoAuditInProgressError);
    await ownerDb().update(seoAudit).set({ status: "terminada" }).where(eq(seoAudit.id, primera.id));
    expect((await espacio.seo.requestAudit(web.id, null)).status).toBe("solicitada");
  });

  it("rechaza topes de páginas fuera de rango", async () => {
    const { espacio, web } = await espacioConWeb();
    await expect(espacio.seo.setSiteSetting(web.id, { auditMode: "demanda", auditMaxPages: 1001, auditJavascript: false })).rejects.toThrow();
    await expectPgError(
      ownerDb().insert(seoAudit).values({ workspaceId: espacio.workspaceId, siteId: web.id, maxPages: 1001 }),
      "23514",
      "seo_audit_pages_ck",
    );
  });

  it("los problemas se identifican por huella única por web y el trabajador los escribe", async () => {
    const { espacio, web } = await espacioConWeb();
    const auditoria = await espacio.seo.requestAudit(web.id, null);
    const fila = {
      workspaceId: espacio.workspaceId,
      siteId: web.id,
      publicId: "iss_abcdefghijklmnopqrst",
      fingerprint: "h1",
      checkCode: "title_missing",
      severity: "alta",
      url: "https://ejemplo.com/",
      firstSeenAuditId: auditoria.id,
      lastSeenAuditId: auditoria.id,
    };
    await workerDb().insert(seoIssue).values(fila);
    await expectPgError(workerDb().insert(seoIssue).values({ ...fila, publicId: "iss_zzzzzzzzzzzzzzzzzzzz" }), "23505", "seo_issue_fingerprint_uq");
    await expectPgError(webDb().insert(seoIssue).values({ ...fila, fingerprint: "h2" }), "42501");
  });
});
