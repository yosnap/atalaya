import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ModuleDisabledError } from "../../connectors/connector";
import { seoCostLedger } from "../../db/schema/seo";
import { eq } from "drizzle-orm";
import { ownerDb } from "../../db/test/helpers";
import { RANKS_SOURCE, readRanksForSite, runRanksTask } from "./ranks-job";
import { hostBelongsToDomain } from "./serp";
import { montarSeo } from "./test-support";

const SERP = "POST api.dataforseo.com/v3/serp/google/organic/live/regular";
const fixture = (nombre: string) => readFileSync(new URL(`./fixtures/${nombre}`, import.meta.url), "utf8");
const DIA = "2026-12-02";

describe("lector de posiciones", () => {
  it("encuentra la primera URL del dominio, también en un subdominio, y guarda rasgos de la SERP", async () => {
    const s = await montarSeo({ fixtures: { [SERP]: { body: fixture("serp-top20.json") } } });
    await s.data.seoKeywords.addMany(s.site.id, "zapatos rojos");
    const r = await readRanksForSite(s.contexto, { workspaceId: s.workspaceId, siteId: s.site.id }, DIA);
    expect(r).toMatchObject({ read: 1, notInTop: 0, budgetExhausted: false });
    const [fila] = await s.data.seoRanks.list(s.site.id, DIA, DIA);
    // El subdominio blog.tienda.es es el primer resultado propio (grupo 2), por delante de www.tienda.es (grupo 3).
    expect(fila).toMatchObject({ position: 2, url: "https://blog.tienda.es/guia-zapatos-rojos?utm=1" });
    expect(fila!.serpFeatures).toEqual(["paid", "people_also_ask", "images"]);
    const cuerpo = JSON.parse(s.rec.calls[0]!.body!)[0];
    expect(cuerpo).toMatchObject({ keyword: "zapatos rojos", location_code: 2724, language_code: "es", device: "desktop", depth: 20 });
  });

  it("sin resultado en el top 20 guarda posición nula, no un error; un dominio parecido no cuenta", async () => {
    const s = await montarSeo({ domain: "mitienda.es", fixtures: { [SERP]: { body: fixture("serp-sin-dominio.json") } } });
    await s.data.seoKeywords.addMany(s.site.id, "botas");
    const r = await readRanksForSite(s.contexto, { workspaceId: s.workspaceId, siteId: s.site.id }, DIA);
    expect(r).toMatchObject({ read: 1, notInTop: 1 });
    const [fila] = await s.data.seoRanks.list(s.site.id, DIA, DIA);
    expect(fila).toMatchObject({ position: null, url: null });
  });

  it("un reintento no repite palabras ya leídas ni vuelve a gastar", async () => {
    const s = await montarSeo({ fixtures: { [SERP]: { body: fixture("serp-top20.json") } } });
    await s.data.seoKeywords.addMany(s.site.id, "uno\ndos\ntres");
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    await readRanksForSite(s.contexto, ids, DIA);
    expect(s.rec.count(SERP)).toBe(3);
    const r2 = await readRanksForSite(s.contexto, ids, DIA);
    expect(r2).toMatchObject({ read: 0, skipped: 3 });
    expect(s.rec.count(SERP)).toBe(3);
    const gasto = await ownerDb().select().from(seoCostLedger).where(eq(seoCostLedger.workspaceId, s.workspaceId));
    expect(gasto).toHaveLength(3);
  });

  it("si cayó entre la llamada y el guardado, no se vuelve a pagar esa palabra", async () => {
    const s = await montarSeo({ fixtures: { [SERP]: { body: fixture("serp-top20.json") } } });
    await s.data.seoKeywords.addMany(s.site.id, "colgada");
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    const [palabra] = await s.data.seo.listKeywords(s.site.id);
    // Reserva abierta sin lectura: el proceso murió tras reservar.
    await ownerDb().insert(seoCostLedger).values({ workspaceId: s.workspaceId, siteId: s.site.id, kind: "posiciones", referenceId: `${palabra!.id}:${DIA}`, estimatedUsd: "0.004800" });
    const r = await readRanksForSite(s.contexto, ids, DIA);
    expect(r).toMatchObject({ read: 0, skipped: 1 });
    expect(s.rec.count()).toBe(0);
  });

  it("con el módulo apagado no sale ninguna petición", async () => {
    const s = await montarSeo({ modulo: false, fixtures: { [SERP]: { body: fixture("serp-top20.json") } } });
    await s.data.seoKeywords.addMany(s.site.id, "algo");
    await expect(readRanksForSite(s.contexto, { workspaceId: s.workspaceId, siteId: s.site.id }, DIA)).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(s.rec.count()).toBe(0);
    const gasto = await ownerDb().select().from(seoCostLedger).where(eq(seoCostLedger.workspaceId, s.workspaceId));
    expect(gasto).toHaveLength(0);
  });

  it("el presupuesto agotado a mitad del lote detiene el resto y deja el trabajo con presupuesto_agotado", async () => {
    // Cada palabra reserva 0,0048: con 0,01 caben dos.
    const s = await montarSeo({ presupuesto: 0.01, fixtures: { [SERP]: { body: fixture("serp-top20.json") } } });
    await s.data.seoKeywords.addMany(s.site.id, "a\nb\nc\nd");
    const trabajo = await s.contexto.getData(s.workspaceId).syncJobs.create({ siteId: s.site.id, source: RANKS_SOURCE, kind: "diaria", rangeFrom: DIA, rangeTo: DIA });
    await runRanksTask({ workspaceId: s.workspaceId, siteId: s.site.id, syncJobId: trabajo.id }, s.contexto);
    expect(s.rec.count(SERP)).toBe(2);
    const final = await s.contexto.getData(s.workspaceId).syncJobs.get(trabajo.id);
    expect(final).toMatchObject({ status: "error", errorCode: "presupuesto_agotado" });
  });

  it("una SERP ilegible no se guarda como fuera del top 20, se registra y mantiene el cobro", async () => {
    const ilegible = JSON.stringify({ status_code: 20000, cost: 0.0048, tasks: [{ status_code: 20000, cost: 0.0048, result: null }] });
    const s = await montarSeo({ fixtures: { [SERP]: { body: ilegible } } });
    await s.data.seoKeywords.addMany(s.site.id, "rota");
    await readRanksForSite(s.contexto, { workspaceId: s.workspaceId, siteId: s.site.id }, DIA).catch(() => undefined);
    expect(await s.data.seoRanks.list(s.site.id, DIA, DIA)).toEqual([]);
    expect(s.lineas.join("")).toContain("seo.posiciones.serp_ilegible");
    const gasto = await ownerDb().select().from(seoCostLedger).where(eq(seoCostLedger.workspaceId, s.workspaceId));
    expect(gasto).toHaveLength(1);
    expect(gasto[0]!.status).not.toBe("liberado");
  });

  it("un fallo ambiguo tras enviar la petición no libera la reserva ni repite el cobro", async () => {
    const s = await montarSeo({ fixtures: { [SERP]: { status: 503, body: "{}" } } });
    await s.data.seoKeywords.addMany(s.site.id, "lenta");
    const ids = { workspaceId: s.workspaceId, siteId: s.site.id };
    await readRanksForSite(s.contexto, ids, DIA).catch(() => undefined);
    const gasto = await ownerDb().select().from(seoCostLedger).where(eq(seoCostLedger.workspaceId, s.workspaceId));
    expect(gasto).toHaveLength(1);
    expect(gasto[0]!.status).not.toBe("liberado");
    await readRanksForSite(s.contexto, ids, DIA).catch(() => undefined);
    expect(s.rec.count(SERP)).toBe(1);
  });

  it("hostBelongsToDomain admite subdominios y www, no sufijos engañosos", () => {
    expect(hostBelongsToDomain("www.tienda.es", "tienda.es")).toBe(true);
    expect(hostBelongsToDomain("blog.tienda.es", "tienda.es")).toBe(true);
    expect(hostBelongsToDomain("xtienda.es", "tienda.es")).toBe(false);
    expect(hostBelongsToDomain("tienda.es.falso.com", "tienda.es")).toBe(false);
  });
});
