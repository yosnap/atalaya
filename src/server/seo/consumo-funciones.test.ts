import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { seoCostLedger } from "../db/schema/seo";
import { closeDatabasesAfterAll, createWorkspace, ownerDb, webDb } from "../db/test/helpers";
import { forWorkspace } from "../db";
import { SEO_FEATURES, type SeoFeature } from "../../shared/seo";
import { createSeoBudget, FeatureDisabledError } from "./budget";
import { SeoAuditInProgressError } from "../db/repositories/seo";
import { montarSeo } from "../sources/dataforseo/test-support";
import { RANKS_SOURCE, readRanksForSite, runRanksTask } from "../sources/dataforseo/ranks-job";
import { BACKLINKS_SOURCE, COMPETITORS_SOURCE, runBacklinksTask, runCompetitorsTask } from "../sources/dataforseo/competitors-job";
import { runAuditStep } from "./audit-job";
import { createLabsClient } from "../sources/dataforseo/labs";
import { createEnriquecedor } from "../sources/dataforseo/enriquecer";
import { runDailyReads } from "../sync/daily";
import type { SyncEnqueuePayload } from "../sync/collect";
import { buildJobContext } from "../worker/test/helpers";

closeDatabasesAfterAll();

const KIND: Record<SeoFeature, "auditoria" | "posiciones" | "competidores" | "backlinks" | "investigacion" | "llm"> = {
  auditoria: "auditoria",
  posiciones: "posiciones",
  competidores: "competidores",
  backlinks: "backlinks",
  geo: "llm",
  investigacion: "investigacion",
  enriquecimiento: "investigacion",
};

describe("interruptor de funciones de pago por web", () => {
  it.each(SEO_FEATURES)("%s apagada no reserva gasto y encendida sí", async (feature) => {
    const s = await montarSeo({ presupuesto: 10 });
    const budget = createSeoBudget({ db: s.contexto.db, workspaceId: s.workspaceId, logger: s.logger });
    const ref = feature === "investigacion" ? "inv:x" : feature === "enriquecimiento" ? "enr:x" : `ref-${feature}`;
    const entrada = { siteId: s.site.id, kind: KIND[feature], feature, referenceId: ref, estimatedUsd: 0.1 };
    await s.data.seoFeatures.set(s.site.id, feature, false);
    await expect(budget.reserveSpend(entrada)).rejects.toBeInstanceOf(FeatureDisabledError);
    expect(await ownerDb().select().from(seoCostLedger).where(eq(seoCostLedger.workspaceId, s.workspaceId))).toHaveLength(0);
    await s.data.seoFeatures.set(s.site.id, feature, true);
    await expect(budget.reserveSpend(entrada)).resolves.toBeDefined();
  });

  it("una web sin ninguna fila tiene todo apagado", async () => {
    const data = await createWorkspace();
    const site = await data.sites.create({ name: "Sin filas", domain: "sin-filas.es" });
    expect(await data.seoFeatures.get(site.id)).toEqual({ auditoria: false, posiciones: false, competidores: false, backlinks: false, investigacion: false, enriquecimiento: false, geo: false });
  });

  it("al activar el módulo SEO se encienden las funciones que faltan y no se pisan las apagadas", async () => {
    const s = await montarSeo();
    const nacidas = await s.data.seoFeatures.get(s.site.id);
    expect(nacidas.geo).toBe(false);
    expect(Object.entries(nacidas).filter(([f]) => f !== "geo").every(([, v]) => v)).toBe(true);
    await s.data.seoFeatures.set(s.site.id, "backlinks", false);
    await s.data.modules.setForSite(s.site.id, "seo", true);
    expect((await s.data.seoFeatures.get(s.site.id)).backlinks).toBe(false);
  });

  it("aísla el interruptor entre espacios", async () => {
    const a = await montarSeo();
    const b = await montarSeo();
    await a.data.seoFeatures.set(a.site.id, "posiciones", false);
    expect((await b.data.seoFeatures.get(b.site.id)).posiciones).toBe(true);
    const ajeno = forWorkspace(webDb(), b.workspaceId);
    expect((await ajeno.seoFeatures.get(a.site.id)).posiciones).toBe(false);
  });

  it("la lectura de posiciones con la función apagada no hace ninguna petición", async () => {
    const s = await montarSeo();
    await s.data.seoKeywords.addMany(s.site.id, "uno");
    await s.data.seoFeatures.set(s.site.id, "posiciones", false);
    const r = await readRanksForSite(s.contexto, { workspaceId: s.workspaceId, siteId: s.site.id }, "2026-12-02");
    expect(r.funcionApagada).toBe(true);
    expect(s.rec.calls).toHaveLength(0);
  });

  it("solicitar una auditoría con la función apagada falla sin crear nada", async () => {
    const s = await montarSeo();
    await s.data.seoFeatures.set(s.site.id, "auditoria", false);
    await expect(s.data.seo.requestAudit(s.site.id, null)).rejects.toBeInstanceOf(FeatureDisabledError);
    expect(await s.data.seo.listAudits(s.site.id, 5)).toHaveLength(0);
    await s.data.seoFeatures.set(s.site.id, "auditoria", true);
    await expect(s.data.seo.requestAudit(s.site.id, null)).resolves.toBeDefined();
    await expect(s.data.seo.requestAudit(s.site.id, null)).rejects.toBeInstanceOf(SeoAuditInProgressError);
  });

  it("la lectura diaria no encola posiciones, competidores ni backlinks apagados", async () => {
    const s = await montarSeo();
    await s.data.seoKeywords.addMany(s.site.id, "uno");
    await s.data.seoFeatures.set(s.site.id, "posiciones", false);
    await s.data.seoFeatures.set(s.site.id, "backlinks", false);
    const base = buildJobContext();
    const encoladas: SyncEnqueuePayload[] = [];
    await runDailyReads(s.workspaceId, base.contexto, async (c) => void encoladas.push(c), new Date("2026-12-10T10:00:00Z"));
    const fuentes = encoladas.map((e) => e.source);
    expect(fuentes).not.toContain("seo_posiciones");
    expect(fuentes).not.toContain("seo_backlinks");
  });

  it("la lectura diaria encola la visibilidad en IA solo con la función encendida y trabajo pendiente", async () => {
    const s = await montarSeo();
    const a = await s.data.seoGeo.addQuestion(s.site.id, "mejor empresa de reformas en Valencia");
    await s.data.seoGeo.setProviders(s.site.id, ["chat_gpt"]);
    expect(a.pregunta.id).toBeTruthy();
    const base = buildJobContext();
    const correr = async () => {
      const encoladas: SyncEnqueuePayload[] = [];
      await runDailyReads(s.workspaceId, base.contexto, async (c) => void encoladas.push(c), new Date("2026-12-10T10:00:00Z"));
      return encoladas.map((e) => e.source);
    };
    expect(await correr()).not.toContain("seo_geo");
    await s.data.seoFeatures.set(s.site.id, "geo", true);
    expect(await correr()).toContain("seo_geo");
  });

  it("el rol de la web no puede borrar filas del interruptor", async () => {
    const s = await montarSeo();
    await expect(webDb().execute(sql`delete from seo_site_feature where site_id = ${s.site.id}`)).rejects.toThrow();
  });

  it("solo los llamadores autorizados reservan gasto", () => {
    const raiz = join(__dirname, "..");
    const permitidos = new Set(["seo/budget.ts", "sources/dataforseo/serp.ts", "sources/dataforseo/competitors.ts", "sources/dataforseo/labs.ts", "sources/dataforseo/enriquecer.ts", "seo/audit-job.ts", "sources/dataforseo/geo.ts"]);
    const hallados: string[] = [];
    const recorrer = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const ruta = join(dir, e.name);
        if (e.isDirectory()) recorrer(ruta);
        else if (/\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) && readFileSync(ruta, "utf8").includes("reserveSpend(")) hallados.push(ruta.slice(raiz.length + 1));
      }
    };
    recorrer(raiz);
    expect(hallados.filter((h) => !permitidos.has(h))).toEqual([]);
  });
});

describe("apagar una función con trabajo ya encolado", () => {
  const casos = [
    { feature: "posiciones", fuente: RANKS_SOURCE, ejecutar: runRanksTask, preparar: (s: Awaited<ReturnType<typeof montarSeo>>) => s.data.seoKeywords.addMany(s.site.id, "uno\ndos") },
    { feature: "competidores", fuente: COMPETITORS_SOURCE, ejecutar: runCompetitorsTask, preparar: (s: Awaited<ReturnType<typeof montarSeo>>) => s.data.seoCompetitors.add(s.site.id, "rival.es") },
    { feature: "backlinks", fuente: BACKLINKS_SOURCE, ejecutar: runBacklinksTask, preparar: async () => undefined },
  ] as const;

  it.each(casos)("$feature: el trabajo ya creado no hace peticiones de pago, no reserva gasto y se cierra sin reintento", async ({ feature, fuente, ejecutar, preparar }) => {
    const s = await montarSeo({ presupuesto: 40 });
    await preparar(s);
    const datos = s.contexto.getData(s.workspaceId);
    // El trabajo se encola con la función encendida y se apaga antes de que el trabajador lo recoja.
    const trabajo = await datos.syncJobs.create({ siteId: s.site.id, source: fuente, kind: "diaria", rangeFrom: "2026-12-10", rangeTo: "2026-12-10" });
    await s.data.seoFeatures.set(s.site.id, feature, false);

    // Si lanzara un error, pg-boss reintentaría el trabajo: debe resolver con normalidad.
    await expect(ejecutar({ workspaceId: s.workspaceId, siteId: s.site.id, syncJobId: trabajo.id }, s.contexto)).resolves.toBeUndefined();

    expect(s.rec.calls).toHaveLength(0);
    expect(await ownerDb().select().from(seoCostLedger).where(eq(seoCostLedger.workspaceId, s.workspaceId))).toHaveLength(0);
    expect(await datos.syncJobs.get(trabajo.id)).toMatchObject({ status: "error", errorCode: "descartado_funcion_apagada" });

    // Una segunda entrega del mismo trabajo tampoco sale a la red.
    await expect(ejecutar({ workspaceId: s.workspaceId, siteId: s.site.id, syncJobId: trabajo.id }, s.contexto)).resolves.toBeUndefined();
    expect(s.rec.calls).toHaveLength(0);
  });
});

describe("los cinco llamadores de reserveSpend con la función apagada", () => {
  const sinSalida = async (s: Awaited<ReturnType<typeof montarSeo>>) => {
    expect(s.rec.calls).toHaveLength(0);
    expect(await ownerDb().select().from(seoCostLedger).where(eq(seoCostLedger.workspaceId, s.workspaceId))).toHaveLength(0);
  };

  it("auditoría: el paso ya encolado se cierra como función apagada sin pedir nada", async () => {
    const s = await montarSeo({ presupuesto: 40 });
    const auditoria = await s.data.seo.requestAudit(s.site.id, null);
    await s.data.seoFeatures.set(s.site.id, "auditoria", false);
    await expect(runAuditStep({ workspaceId: s.workspaceId, siteId: s.site.id, auditId: auditoria.id }, s.contexto)).resolves.toBe("fallida");
    await sinSalida(s);
  });

  it("investigación: investigar lanza FeatureDisabledError sin ninguna petición ni gasto", async () => {
    const s = await montarSeo({ presupuesto: 40 });
    await s.data.seoFeatures.set(s.site.id, "investigacion", false);
    const budget = createSeoBudget({ db: s.contexto.db, workspaceId: s.workspaceId, logger: s.logger });
    const cliente = createLabsClient({ db: s.contexto.db, getData: s.contexto.getData, transport: s.contexto.transport, logger: s.logger }, budget);
    await expect(cliente.investigar({ workspaceId: s.workspaceId, siteId: s.site.id }, "zapatos", "2026-12-10")).rejects.toBeInstanceOf(FeatureDisabledError);
    await sinSalida(s);
  });

  it("enriquecimiento: enriquecer lanza FeatureDisabledError sin ninguna petición ni gasto", async () => {
    const s = await montarSeo({ presupuesto: 40 });
    await s.data.seoFeatures.set(s.site.id, "enriquecimiento", false);
    const budget = createSeoBudget({ db: s.contexto.db, workspaceId: s.workspaceId, logger: s.logger });
    const cliente = createEnriquecedor({ db: s.contexto.db, getData: s.contexto.getData, transport: s.contexto.transport, logger: s.logger }, budget);
    await expect(cliente.enriquecer({ workspaceId: s.workspaceId, siteId: s.site.id }, ["zapatos"], "2026-12-10")).rejects.toBeInstanceOf(FeatureDisabledError);
    await sinSalida(s);
  });
});
