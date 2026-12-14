import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ModuleDisabledError } from "../../connectors/connector";
import { seoCostLedger } from "../../db/schema/seo";
import { ownerDb } from "../../db/test/helpers";
import { BudgetExceededError, DuplicateReservationError, createSeoBudget } from "../../seo/budget";
import { FeatureDisabledError } from "../../seo/feature-disabled";
import { createGeoClient, referenciaGeo } from "./geo";
import { GEO_PLAZO_MAXIMO_MS, runGeoForSite } from "./geo-job";
import { montarSeo } from "./test-support";

const POST = "POST api.dataforseo.com/v3/ai_optimization/chat_gpt/llm_responses/task_post";
const LISTAS = "GET api.dataforseo.com/v3/ai_optimization/chat_gpt/llm_responses/tasks_ready";
const ID_FIXTURE = "12141234-0000-0000-0000-000000000001";
const fixture = (n: string, id = ID_FIXTURE) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8").replaceAll(ID_FIXTURE, id);
const AHORA = new Date("2026-12-14T10:00:00Z");
const SEMANA = "2026-12-14";

/** Cada prueba usa un id de tarea propio: el proveedor no repite ids y la base los exige únicos. */
function completas(sustituciones: { listas?: string; get?: string } = {}) {
  const id = randomUUID();
  return {
    id,
    fixtures: {
      [POST]: { body: fixture("llm-task-post.json", id) },
      [LISTAS]: { body: fixture(sustituciones.listas ?? "llm-tasks-ready.json", id) },
      [`GET api.dataforseo.com/v3/ai_optimization/chat_gpt/llm_responses/task_get/${id}`]: { body: fixture(sustituciones.get ?? "llm-task-get.json", id) },
    },
  };
}

type S = Awaited<ReturnType<typeof montarSeo>>;

async function preparar(opciones: Parameters<typeof montarSeo>[0] = {}, encendida = true) {
  const s = await montarSeo({ domain: "tienda.es", ...opciones });
  if (encendida) await s.data.seoFeatures.set(s.site.id, "geo", true);
  const a = await s.data.seoGeo.addQuestion(s.site.id, "mejor empresa de reformas en Valencia");
  await s.data.seoGeo.confirm(s.site.id, [a.pregunta.id]);
  await s.data.seoGeo.setProviders(s.site.id, ["chat_gpt"]);
  return { s, preguntaId: a.pregunta.id };
}
const libro = (s: S) => ownerDb().select().from(seoCostLedger).where(eq(seoCostLedger.workspaceId, s.workspaceId));
const deps = (s: S) => ({ db: s.contexto.db, getData: s.contexto.getData, transport: s.contexto.transport, logger: s.logger });
const ids = (s: S) => ({ workspaceId: s.workspaceId, siteId: s.site.id });

describe("cliente de respuestas de IA", () => {
  it("publica con reserva abierta y la referencia determinista", async () => {
    const { s, preguntaId } = await preparar({ fixtures: completas().fixtures });
    const cliente = createGeoClient(deps(s), createSeoBudget({ db: s.contexto.db, workspaceId: s.workspaceId, logger: s.logger }));
    const r = await cliente.publicar(ids(s), { questionId: preguntaId, provider: "chat_gpt", semana: SEMANA, pregunta: "mejor empresa de reformas en Valencia" });
    expect(r.taskId).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(s.rec.calls[0]!.body!)[0]).toMatchObject({ user_prompt: "mejor empresa de reformas en Valencia", web_search: true });
    const gasto = await libro(s);
    expect(gasto).toHaveLength(1);
    expect(gasto[0]).toMatchObject({ kind: "llm", status: "reservado", referenceId: referenciaGeo(preguntaId, "chat_gpt", SEMANA) });
  });

  it("la misma pregunta, modelo y semana no se paga dos veces", async () => {
    const { s, preguntaId } = await preparar({ fixtures: completas().fixtures });
    const cliente = createGeoClient(deps(s), createSeoBudget({ db: s.contexto.db, workspaceId: s.workspaceId, logger: s.logger }));
    const t = { questionId: preguntaId, provider: "chat_gpt" as const, semana: SEMANA, pregunta: "p" };
    await cliente.publicar(ids(s), t);
    await expect(cliente.publicar(ids(s), t)).rejects.toBeInstanceOf(DuplicateReservationError);
    expect(s.rec.calls).toHaveLength(1);
  });

  it("con la función apagada, sin presupuesto o con el módulo apagado no sale ninguna petición", async () => {
    for (const [opciones, encendida, error] of [
      [{ fixtures: completas().fixtures }, false, FeatureDisabledError],
      [{ fixtures: completas().fixtures, presupuesto: 0.001 }, true, BudgetExceededError],
      [{ fixtures: completas().fixtures, modulo: false }, true, ModuleDisabledError],
    ] as const) {
      const { s, preguntaId } = await preparar(opciones, encendida);
      const cliente = createGeoClient(deps(s), createSeoBudget({ db: s.contexto.db, workspaceId: s.workspaceId, logger: s.logger }));
      await expect(cliente.publicar(ids(s), { questionId: preguntaId, provider: "chat_gpt", semana: SEMANA, pregunta: "p" })).rejects.toBeInstanceOf(error);
      expect(s.rec.calls).toHaveLength(0);
      expect(await libro(s)).toHaveLength(0);
    }
  });

  it("un rechazo seguro libera la reserva y un fallo ambiguo la mantiene", async () => {
    const rechazo = await preparar({ fixtures: { [POST]: { body: fixture("dataforseo-rechazo.json") } } });
    const c1 = createGeoClient(deps(rechazo.s), createSeoBudget({ db: rechazo.s.contexto.db, workspaceId: rechazo.s.workspaceId, logger: rechazo.s.logger }));
    await expect(c1.publicar(ids(rechazo.s), { questionId: rechazo.preguntaId, provider: "chat_gpt", semana: SEMANA, pregunta: "p" })).rejects.toBeTruthy();
    expect((await libro(rechazo.s)).map((f) => f.status)).toEqual(["liberado"]);
    const ambiguo = await preparar({ fixtures: { [POST]: { status: 503, body: "{}" } } });
    const c2 = createGeoClient(deps(ambiguo.s), createSeoBudget({ db: ambiguo.s.contexto.db, workspaceId: ambiguo.s.workspaceId, logger: ambiguo.s.logger }));
    await expect(c2.publicar(ids(ambiguo.s), { questionId: ambiguo.preguntaId, provider: "chat_gpt", semana: SEMANA, pregunta: "p" })).rejects.toBeTruthy();
    expect((await libro(ambiguo.s)).map((f) => f.status)).toEqual(["reservado"]);
  });

  it("no escribe credenciales en los registros", async () => {
    const { s, preguntaId } = await preparar({ fixtures: { [POST]: { status: 503, body: "{}" } } });
    const cliente = createGeoClient(deps(s), createSeoBudget({ db: s.contexto.db, workspaceId: s.workspaceId, logger: s.logger }));
    await cliente.publicar(ids(s), { questionId: preguntaId, provider: "chat_gpt", semana: SEMANA, pregunta: "p" }).catch(() => undefined);
    const texto = s.lineas.join("");
    expect(texto).toContain("seo.geo.cobro_ambiguo");
    expect(texto).not.toContain("clave-de-prueba");
    expect(texto).not.toContain("Basic ");
  });
});

describe("ronda de visibilidad en IA", () => {
  it("publica, recoge, detecta la mención y confirma el gasto con el coste real", async () => {
    const { s } = await preparar({ fixtures: completas().fixtures });
    const r = await runGeoForSite(deps(s), ids(s), AHORA);
    expect(r).toMatchObject({ published: 1, collected: 1, failed: 0 });
    const vista = await s.data.seoGeo.weekView(s.site.id, SEMANA);
    expect(vista).toHaveLength(1);
    expect(vista[0]).toMatchObject({ status: "terminada", mentioned: true, cited: true, position: 2 });
    const gasto = await libro(s);
    expect(gasto[0]).toMatchObject({ status: "confirmado" });
    expect(Number(gasto[0]!.actualUsd)).toBeCloseTo(0.0118, 4);
  });

  it("repetir la ronda no vuelve a pagar ni a publicar", async () => {
    const { s } = await preparar({ fixtures: completas().fixtures });
    await runGeoForSite(deps(s), ids(s), AHORA);
    const r = await runGeoForSite(deps(s), ids(s), AHORA);
    expect(r).toMatchObject({ published: 0, collected: 0 });
    expect(s.rec.calls.filter((c) => c.url.includes("task_post"))).toHaveLength(1);
    expect(await libro(s)).toHaveLength(1);
  });

  it("con la función apagada no hay peticiones y queda marcado", async () => {
    const { s } = await preparar({ fixtures: completas().fixtures }, false);
    const r = await runGeoForSite(deps(s), ids(s), AHORA);
    expect(r.funcionApagada).toBe(true);
    expect(s.rec.calls).toHaveLength(0);
  });

  it("una tarea sin resultado tras 72 horas se da por perdida y confirma la estimación", async () => {
    const { s } = await preparar({ fixtures: completas({ listas: "llm-tasks-ready-vacio.json" }).fixtures });
    await runGeoForSite(deps(s), ids(s), AHORA);
    const tarde = new Date(AHORA.getTime() + GEO_PLAZO_MAXIMO_MS + 3_600_000);
    const r = await runGeoForSite(deps(s), ids(s), tarde);
    expect(r.failed).toBe(1);
    expect((await libro(s))[0]).toMatchObject({ status: "confirmado" });
    expect((await s.data.seoGeo.weekView(s.site.id, SEMANA))[0]?.status).toBe("fallida");
  });

  it("una respuesta ilegible se marca fallida y no se queda con la reserva abierta", async () => {
    const { s } = await preparar({ fixtures: completas({ get: "llm-task-get-ilegible.json" }).fixtures });
    const r = await runGeoForSite(deps(s), ids(s), AHORA);
    expect(r.failed).toBe(1);
    expect((await libro(s))[0]).toMatchObject({ status: "confirmado" });
  });

  it("un cobro ambiguo sin identificador se cierra como fallido y no deja trabajo pendiente", async () => {
    const { s } = await preparar({ fixtures: { [POST]: { status: 503, body: "{}" } } });
    await runGeoForSite(deps(s), ids(s), AHORA);
    expect((await libro(s))[0]).toMatchObject({ status: "reservado" });
    const r = await runGeoForSite(deps(s), ids(s), AHORA);
    expect(r.failed).toBe(1);
    expect((await libro(s))[0]).toMatchObject({ status: "confirmado" });
    expect((await s.data.seoGeo.weekView(s.site.id, SEMANA))[0]?.status).toBe("fallida");
    expect(await s.data.seoGeo.hasWork(s.site.id, SEMANA)).toBe(false);
  });

  it("no envía preguntas desactivadas ni sin confirmar", async () => {
    const { s, preguntaId } = await preparar({ fixtures: completas().fixtures });
    await s.data.seoGeo.setActive(s.site.id, preguntaId, false);
    const r = await runGeoForSite(deps(s), ids(s), AHORA);
    expect(r.published).toBe(0);
    expect(s.rec.calls.filter((c) => c.url.includes("task_post"))).toHaveLength(0);
  });

  it("el plazo de 72 horas cuenta desde el envío, no desde la creación de la tarea", async () => {
    const { s } = await preparar({ fixtures: completas({ listas: "llm-tasks-ready-vacio.json" }).fixtures });
    await runGeoForSite(deps(s), ids(s), AHORA);
    const [t] = await s.data.seoGeo.listTasks(s.site.id, ["enviada"]);
    expect(t?.sentAt?.getTime()).toBe(AHORA.getTime());
    const r = await runGeoForSite(deps(s), ids(s), new Date(AHORA.getTime() + GEO_PLAZO_MAXIMO_MS - 60_000));
    expect(r.failed).toBe(0);
    expect((await libro(s))[0]).toMatchObject({ status: "reservado" });
  });

  it("una respuesta con coste cero se guarda con coste cero", async () => {
    const { s } = await preparar({ fixtures: completas({ get: "llm-task-get-gratis.json" }).fixtures });
    const r = await runGeoForSite(deps(s), ids(s), AHORA);
    expect(r).toMatchObject({ collected: 1, failed: 0 });
    const gasto = await libro(s);
    expect(gasto[0]).toMatchObject({ status: "confirmado" });
    expect(Number(gasto[0]!.actualUsd)).toBe(0);
  });

  it("solo consulta los modelos elegidos, como mucho tres", async () => {
    const { s } = await preparar({ fixtures: completas().fixtures });
    await expect(s.data.seoGeo.setProviders(s.site.id, ["chat_gpt", "claude", "gemini", "perplexity"])).rejects.toThrow();
  });
});
