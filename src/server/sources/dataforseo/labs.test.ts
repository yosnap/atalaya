import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ModuleDisabledError } from "../../connectors/connector";
import { seoCostLedger } from "../../db/schema/seo";
import { BudgetExceededError, DuplicateReservationError, createSeoBudget } from "../../seo/budget";
import { ownerDb } from "../../db/test/helpers";
import { competenciaNumerica, createLabsClient, referenciaInvestigacion } from "./labs";
import { montarSeo } from "./test-support";

const SUGERENCIAS = "POST api.dataforseo.com/v3/dataforseo_labs/google/keyword_suggestions/live";
const RELACIONADAS = "POST api.dataforseo.com/v3/dataforseo_labs/google/keywords_for_keywords/live";
const VOLUMEN = "POST api.dataforseo.com/v3/keywords_data/google_ads/search_volume/live";
const fixture = (nombre: string) => readFileSync(new URL(`./fixtures/${nombre}`, import.meta.url), "utf8");
const DIA = "2026-12-09";
const SEMILLA = "fontanero zaragoza";

const tresFixtures = {
  [SUGERENCIAS]: { body: fixture("keyword-suggestions.json") },
  [RELACIONADAS]: { body: fixture("keywords-for-keywords.json") },
  [VOLUMEN]: { body: fixture("search-volume.json") },
};

function clienteDe(s: Awaited<ReturnType<typeof montarSeo>>) {
  const budget = createSeoBudget({ db: s.contexto.db, workspaceId: s.workspaceId, logger: s.logger });
  return {
    budget,
    cliente: createLabsClient({ db: s.contexto.db, getData: s.contexto.getData, transport: s.contexto.transport }, budget),
  };
}

async function libro(s: Awaited<ReturnType<typeof montarSeo>>) {
  return ownerDb().select().from(seoCostLedger).where(eq(seoCostLedger.workspaceId, s.workspaceId));
}

describe("investigación de palabras clave (Labs + Keywords Data)", () => {
  it("une sugerencias, relacionadas y volumen: las métricas de volumen mandan y la fuente pasa a ellas", async () => {
    const s = await montarSeo({ fixtures: tresFixtures });
    const { cliente } = clienteDe(s);
    const r = await cliente.investigar({ workspaceId: s.workspaceId, siteId: s.site.id }, SEMILLA, DIA);
    expect(s.rec.calls).toHaveLength(3);
    // El ítem sin keyword de las sugerencias se descarta; quedan las 4 distintas.
    expect(r.filas.map((f) => f.keyword)).toEqual([
      "fontanero zaragoza",
      "fontanero de urgencias zaragoza",
      "avería fontanería zaragoza",
      "empresas de fontanería zaragoza",
    ]);
    const principal = r.filas[0]!;
    expect(principal).toMatchObject({ volume: 1900, competition: 0.55, cpc: 2.1, source: "keywords_data.search_volume" });
    // La competencia «LOW» no es numérica: conserva la de Labs (0.2) pero la fuente sí pasa a volumen.
    const averia = r.filas.find((f) => f.keyword === "avería fontanería zaragoza")!;
    expect(averia).toMatchObject({ volume: 170, competition: 0.2, source: "keywords_data.search_volume" });
    expect(r.costeUsd).toBeCloseTo(0.17, 6);
    // Las tres llamadas llevan su reserva confirmada con el coste real.
    const gasto = await libro(s);
    expect(gasto).toHaveLength(3);
    expect(gasto.every((f) => f.kind === "investigacion" && f.status === "confirmado")).toBe(true);
    const hashes = gasto.map((f) => f.referenceId).sort();
    const esperados = ["sug", "rel", "vol"].map((p) => referenciaInvestigacion(s.site.id, SEMILLA, DIA, p as "sug")).sort();
    expect(hashes).toEqual(esperados);
    // El cuerpo de las llamadas: semilla normalizada, ubicación y language por defecto de SEO.
    const cuerpoSug = JSON.parse(s.rec.calls[0]!.body!)[0];
    expect(cuerpoSug).toMatchObject({ keyword: SEMILLA, limit: 100, location_code: 2724, language_code: "es" });
    const cuerpoRel = JSON.parse(s.rec.calls[1]!.body!)[0];
    expect(cuerpoRel).toMatchObject({ keywords: [SEMILLA], limit: 100 });
    const cuerpoVol = JSON.parse(s.rec.calls[2]!.body!)[0];
    expect(cuerpoVol.keywords).toHaveLength(4);
    expect(cuerpoVol.keyword_list).toBeUndefined();
    expect(r.parcial).toEqual([]);
  });

  it("un fallo ambiguo en el volumen tras cobrar lo anterior no pierde lo pagado y se marca como parcial", async () => {
    const s = await montarSeo({ fixtures: { ...tresFixtures, [VOLUMEN]: { status: 503, body: "{}" } } });
    const { cliente } = clienteDe(s);
    const r = await cliente.investigar({ workspaceId: s.workspaceId, siteId: s.site.id }, SEMILLA, DIA);
    expect(r.parcial).toEqual(["volumen"]);
    expect(r.filas.length).toBe(4);
    expect(r.filas[0]).toMatchObject({ volume: 1300, source: "labs.keyword_suggestions" });
    const gasto = await libro(s);
    // La reserva de volumen queda viva (posible cobro) hasta conciliarla.
    expect(gasto.find((f) => f.referenceId.endsWith(":vol"))!.status).toBe("reservado");
    expect(gasto.filter((f) => f.status === "confirmado")).toHaveLength(2);
  });

  it("un fallo ambiguo en las relacionadas se marca como parcial y se continúa", async () => {
    const s = await montarSeo({ fixtures: { ...tresFixtures, [RELACIONADAS]: { status: 503, body: "{}" } } });
    const { cliente } = clienteDe(s);
    const r = await cliente.investigar({ workspaceId: s.workspaceId, siteId: s.site.id }, SEMILLA, DIA);
    expect(r.parcial).toEqual(["relacionadas"]);
    expect(s.rec.calls).toHaveLength(3);
  });

  it("la misma semilla el mismo día no se paga dos veces", async () => {
    const s = await montarSeo({ fixtures: tresFixtures });
    const { cliente } = clienteDe(s);
    await cliente.investigar({ workspaceId: s.workspaceId, siteId: s.site.id }, SEMILLA, DIA);
    await expect(cliente.investigar({ workspaceId: s.workspaceId, siteId: s.site.id }, SEMILLA, DIA)).rejects.toBeInstanceOf(DuplicateReservationError);
    expect(s.rec.calls).toHaveLength(3);
  });

  it("sin presupuesto no sale ninguna llamada", async () => {
    const s = await montarSeo({ presupuesto: 0.01, fixtures: tresFixtures });
    const { cliente } = clienteDe(s);
    await expect(cliente.investigar({ workspaceId: s.workspaceId, siteId: s.site.id }, SEMILLA, DIA)).rejects.toBeInstanceOf(BudgetExceededError);
    expect(s.rec.calls).toHaveLength(0);
    expect(await libro(s)).toHaveLength(0);
  });

  it("con el módulo apagado no sale ninguna petición", async () => {
    const s = await montarSeo({ modulo: false, fixtures: tresFixtures });
    const { cliente } = clienteDe(s);
    await expect(cliente.investigar({ workspaceId: s.workspaceId, siteId: s.site.id }, SEMILLA, DIA)).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(s.rec.calls).toHaveLength(0);
  });

  it("las relacionadas rechazadas no abortan la investigación: se guarda con lo de sugerencias y volumen", async () => {
    const s = await montarSeo({ fixtures: { ...tresFixtures, [RELACIONADAS]: { body: fixture("dataforseo-rechazo.json") } } });
    const { cliente } = clienteDe(s);
    const r = await cliente.investigar({ workspaceId: s.workspaceId, siteId: s.site.id }, SEMILLA, DIA);
    expect(s.rec.calls).toHaveLength(3);
    // Sin las relacionadas, «empresas de fontanería zaragoza» no entra.
    expect(r.filas.map((f) => f.keyword)).toEqual(["fontanero zaragoza", "fontanero de urgencias zaragoza", "avería fontanería zaragoza"]);
    const gasto = await libro(s);
    const porParte = Object.fromEntries(gasto.map((f) => [f.referenceId.endsWith(":rel") ? "rel" : f.referenceId.endsWith(":vol") ? "vol" : "sug", f.status]));
    expect(porParte).toEqual({ sug: "confirmado", rel: "liberado", vol: "confirmado" });
  });

  it("el volumen rechazado deja las filas sin métricas de volumen y con fuente de Labs", async () => {
    const s = await montarSeo({ fixtures: { ...tresFixtures, [VOLUMEN]: { body: fixture("dataforseo-rechazo.json") } } });
    const { cliente } = clienteDe(s);
    const r = await cliente.investigar({ workspaceId: s.workspaceId, siteId: s.site.id }, SEMILLA, DIA);
    const principal = r.filas[0]!;
    expect(principal).toMatchObject({ volume: 1300, competition: 0.42, source: "labs.keyword_suggestions" });
    const gasto = await libro(s);
    expect(gasto.filter((f) => f.status === "confirmado")).toHaveLength(2);
    expect(gasto.some((f) => f.referenceId.endsWith(":vol") && f.status === "liberado")).toBe(true);
  });

  it("un fallo ambiguo en las sugerencias mantiene la reserva y no llama a las demás", async () => {
    const s = await montarSeo({ fixtures: { ...tresFixtures, [SUGERENCIAS]: { status: 503, body: "{}" } } });
    const { cliente } = clienteDe(s);
    await expect(cliente.investigar({ workspaceId: s.workspaceId, siteId: s.site.id }, SEMILLA, DIA)).rejects.toBeDefined();
    expect(s.rec.calls).toHaveLength(1);
    const gasto = await libro(s);
    expect(gasto).toHaveLength(1);
    expect(gasto[0]!.status).toBe("reservado");
  });

  it("la competencia solo admite números entre 0 y 1", () => {
    expect(competenciaNumerica(0.42)).toBe(0.42);
    expect(competenciaNumerica(0)).toBe(0);
    expect(competenciaNumerica(1)).toBe(1);
    expect(competenciaNumerica("LOW")).toBeNull();
    expect(competenciaNumerica(1.5)).toBeNull();
    expect(competenciaNumerica(-0.1)).toBeNull();
    expect(competenciaNumerica(undefined)).toBeNull();
  });

  it("la referencia de gasto es determinista y distinta por parte y día", () => {
    const a = referenciaInvestigacion("web-1", "fontanero zaragoza", DIA, "sug");
    expect(a).toBe(referenciaInvestigacion("web-1", "fontanero zaragoza", DIA, "sug"));
    expect(a).not.toBe(referenciaInvestigacion("web-1", "fontanero zaragoza", DIA, "vol"));
    expect(a).not.toBe(referenciaInvestigacion("web-1", "fontanero zaragoza", "2026-12-10", "sug"));
    expect(a).not.toBe(referenciaInvestigacion("web-2", "fontanero zaragoza", DIA, "sug"));
    expect(a.startsWith("inv:web-1:")).toBe(true);
  });
});