import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ModuleDisabledError } from "../../connectors/connector";
import { seoCostLedger } from "../../db/schema/seo";
import { BudgetExceededError, DuplicateReservationError, createSeoBudget } from "../../seo/budget";
import { ownerDb } from "../../db/test/helpers";
import { backlinksParcial, createCompetitorsClient, referenciaBacklinks, referenciaCompetidor } from "./competitors";
import { montarSeo } from "./test-support";

const RANKED = "POST api.dataforseo.com/v3/dataforseo_labs/google/ranked_keywords/live";
const RESUMEN = "POST api.dataforseo.com/v3/backlinks/summary/live";
const DOMINIOS = "POST api.dataforseo.com/v3/backlinks/referring_domains/live";
const fixture = (nombre: string) => readFileSync(new URL(`./fixtures/${nombre}`, import.meta.url), "utf8");
const SEMANA = "2026-12-07";
const MES = "2026-12";
const COMPETIDOR = { id: "7f6f1f0e-0000-4000-8000-000000000001", domain: "rival.es" };

const fixtures = {
  [RANKED]: { body: fixture("ranked-keywords.json") },
  [RESUMEN]: { body: fixture("backlinks-summary.json") },
  [DOMINIOS]: { body: fixture("backlinks-referring-domains.json") },
};

function clienteDe(s: Awaited<ReturnType<typeof montarSeo>>) {
  const budget = createSeoBudget({ db: s.contexto.db, workspaceId: s.workspaceId, logger: s.logger });
  return createCompetitorsClient({ db: s.contexto.db, getData: s.contexto.getData, transport: s.contexto.transport, logger: s.logger }, budget);
}
const libro = (s: Awaited<ReturnType<typeof montarSeo>>) => ownerDb().select().from(seoCostLedger).where(eq(seoCostLedger.workspaceId, s.workspaceId));

describe("lectura de competidores (ranked_keywords)", () => {
  it("normaliza las filas, descarta lo ilegible y confirma el gasto con la referencia semanal", async () => {
    const s = await montarSeo({ fixtures });
    const r = await clienteDe(s).rastrearCompetidor({ workspaceId: s.workspaceId, siteId: s.site.id }, COMPETIDOR, SEMANA);
    expect(r.filas.map((f) => f.keyword)).toEqual(["fontanero zaragoza", "desatascos zaragoza", "urgencias fontanero"]);
    // La posición es `rank_group` tal cual (con empates), no el orden de llegada; sin rank_group el item se descarta.
    expect(r.filas.map((f) => f.position)).toEqual([3, 5, 3]);
    expect(r.filas[0]).toMatchObject({ position: 3, volume: 1900, competition: 0.55, cpc: 2.1, keywordDifficulty: 41 });
    // Dificultad fuera de 0..100 no se guarda; la competencia en texto no es numérica.
    expect(r.filas[1]).toMatchObject({ position: 5, volume: 590, keywordDifficulty: null, cpc: null });
    expect(JSON.parse(s.rec.calls[0]!.body!)[0]).toMatchObject({ target: "rival.es", location_code: 2724, language_code: "es" });
    const gasto = await libro(s);
    expect(gasto).toHaveLength(1);
    expect(gasto[0]).toMatchObject({ kind: "competidores", status: "confirmado", referenceId: referenciaCompetidor(COMPETIDOR.id, SEMANA) });
  });

  it("guarda las posiciones con empates tal como llegan (3, 3, 5)", async () => {
    const s = await montarSeo({ fixtures });
    const r = await clienteDe(s).rastrearCompetidor({ workspaceId: s.workspaceId, siteId: s.site.id }, COMPETIDOR, SEMANA);
    expect(r.filas.map((f) => f.position).sort()).toEqual([3, 3, 5]);
  });

  it("si la lectura falla tras una respuesta pagada, el gasto queda confirmado y el error registrado", async () => {
    const ilegible = JSON.parse(fixture("backlinks-summary.json"));
    ilegible.tasks[0].result = ["no es un resumen"];
    const s = await montarSeo({ fixtures: { ...fixtures, [RESUMEN]: { body: JSON.stringify(ilegible) } } });
    await expect(clienteDe(s).leerBacklinks({ workspaceId: s.workspaceId, siteId: s.site.id }, "tienda.es", MES)).rejects.toThrow("ilegible");
    const gasto = await libro(s);
    expect(gasto).toHaveLength(1);
    expect(gasto[0]).toMatchObject({ kind: "backlinks", status: "confirmado" });
    expect(s.lineas.join("")).toContain("seo.backlinks.pagado_sin_guardar");
  });

  it("la misma semana no se paga dos veces", async () => {
    const s = await montarSeo({ fixtures });
    const cliente = clienteDe(s);
    const scope = { workspaceId: s.workspaceId, siteId: s.site.id };
    await cliente.rastrearCompetidor(scope, COMPETIDOR, SEMANA);
    await expect(cliente.rastrearCompetidor(scope, COMPETIDOR, SEMANA)).rejects.toBeInstanceOf(DuplicateReservationError);
    expect(s.rec.calls).toHaveLength(1);
  });

  it("sin presupuesto no sale ninguna llamada ni queda reserva", async () => {
    const s = await montarSeo({ presupuesto: 0.001, fixtures });
    await expect(clienteDe(s).rastrearCompetidor({ workspaceId: s.workspaceId, siteId: s.site.id }, COMPETIDOR, SEMANA)).rejects.toBeInstanceOf(BudgetExceededError);
    expect(s.rec.calls).toHaveLength(0);
    expect(await libro(s)).toHaveLength(0);
  });

  it("con el módulo apagado no sale ninguna petición", async () => {
    const s = await montarSeo({ modulo: false, fixtures });
    await expect(clienteDe(s).rastrearCompetidor({ workspaceId: s.workspaceId, siteId: s.site.id }, COMPETIDOR, SEMANA)).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(s.rec.calls).toHaveLength(0);
  });

  it("un rechazo seguro libera la reserva y un fallo ambiguo la mantiene", async () => {
    const rechazo = await montarSeo({ fixtures: { [RANKED]: { body: fixture("dataforseo-rechazo.json") } } });
    await expect(clienteDe(rechazo).rastrearCompetidor({ workspaceId: rechazo.workspaceId, siteId: rechazo.site.id }, COMPETIDOR, SEMANA)).rejects.toBeTruthy();
    expect((await libro(rechazo)).map((f) => f.status)).toEqual(["liberado"]);
    const ambiguo = await montarSeo({ fixtures: { [RANKED]: { status: 503, body: "{}" } } });
    await expect(clienteDe(ambiguo).rastrearCompetidor({ workspaceId: ambiguo.workspaceId, siteId: ambiguo.site.id }, COMPETIDOR, SEMANA)).rejects.toBeTruthy();
    expect((await libro(ambiguo)).map((f) => f.status)).toEqual(["reservado"]);
  });
});

describe("lectura mensual de backlinks", () => {
  it("guarda resumen y dominios únicos con dos reservas confirmadas", async () => {
    const s = await montarSeo({ fixtures });
    const r = await clienteDe(s).leerBacklinks({ workspaceId: s.workspaceId, siteId: s.site.id }, "tienda.es", MES);
    expect(r.resumen).toEqual({ backlinks: 1840, referringDomains: 96, referringPages: 410, brokenBacklinks: 7, rank: 312 });
    expect(r.dominios.map((d) => d.domain)).toEqual(["blog-ejemplo.com", "directorio.es"]);
    expect(r.dominios[0]).toMatchObject({ rank: 540, backlinks: 12, spamScore: 3 });
    expect(r.dominios[0]!.firstSeen?.toISOString()).toBe("2025-10-16T16:46:16.000Z");
    // Una puntuación de spam fuera de 0..100 no se guarda.
    expect(r.dominios[1]).toMatchObject({ rank: null, spamScore: null });
    const gasto = await libro(s);
    expect(gasto.map((f) => f.referenceId).sort()).toEqual([referenciaBacklinks(s.site.id, MES), `${referenciaBacklinks(s.site.id, MES)}:dom`].sort());
    expect(gasto.every((f) => f.kind === "backlinks" && f.status === "confirmado")).toBe(true);
  });

  it("el mismo mes no se paga dos veces y sin módulo no hay peticiones", async () => {
    const s = await montarSeo({ fixtures });
    const cliente = clienteDe(s);
    const scope = { workspaceId: s.workspaceId, siteId: s.site.id };
    await cliente.leerBacklinks(scope, "tienda.es", MES);
    await expect(cliente.leerBacklinks(scope, "tienda.es", MES)).rejects.toBeInstanceOf(DuplicateReservationError);
    expect(s.rec.calls).toHaveLength(2);
    const apagado = await montarSeo({ modulo: false, fixtures });
    await expect(clienteDe(apagado).leerBacklinks({ workspaceId: apagado.workspaceId, siteId: apagado.site.id }, "tienda.es", MES)).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(apagado.rec.calls).toHaveLength(0);
  });

  it("si los dominios fallan se conserva el resumen ya pagado", async () => {
    const s = await montarSeo({ fixtures: { ...fixtures, [DOMINIOS]: { body: fixture("dataforseo-rechazo.json") } } });
    const r = await clienteDe(s).leerBacklinks({ workspaceId: s.workspaceId, siteId: s.site.id }, "tienda.es", MES);
    expect(r.resumen.backlinks).toBe(1840);
    expect(r.dominios).toEqual([]);
    // La pantalla no debe decir «no trajo dominios»: no se pudieron obtener.
    expect(r.dominiosCompletos).toBe(false);
  });

  it("con dominios obtenidos la lectura es completa", async () => {
    const s = await montarSeo({ fixtures });
    const r = await clienteDe(s).leerBacklinks({ workspaceId: s.workspaceId, siteId: s.site.id }, "tienda.es", MES);
    expect(r.dominiosCompletos).toBe(true);
  });

  it("un fallo ambiguo en los dominios se propaga y deja el resumen pagado recuperable", async () => {
    const s = await montarSeo({ fixtures: { ...fixtures, [DOMINIOS]: { status: 503, body: "{}" } } });
    const error = await clienteDe(s).leerBacklinks({ workspaceId: s.workspaceId, siteId: s.site.id }, "tienda.es", MES).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(backlinksParcial(error)).toMatchObject({ resumen: { backlinks: 1840 }, dominios: [], dominiosCompletos: false });
  });

  it("con la referencia de dominios ya gastada no se repite la llamada y la lectura queda incompleta", async () => {
    const s = await montarSeo({ fixtures });
    const budget = createSeoBudget({ db: s.contexto.db, workspaceId: s.workspaceId, logger: s.logger });
    const permiso = await budget.reserveSpend({ siteId: s.site.id, kind: "backlinks", feature: "backlinks", referenceId: `${referenciaBacklinks(s.site.id, MES)}:dom`, estimatedUsd: 0.05 });
    await budget.confirmSpend(permiso, 0.05);
    const r = await clienteDe(s).leerBacklinks({ workspaceId: s.workspaceId, siteId: s.site.id }, "tienda.es", MES);
    expect(r.dominiosCompletos).toBe(false);
    expect(s.rec.calls.filter((c) => c.url.includes("referring_domains"))).toHaveLength(0);
  });
});
