import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { seoAudit, seoCostLedger, seoIssue } from "../db/schema/seo";
import { providerAccount } from "../db/schema/accounts";
import { ownerDb } from "../db/test/helpers";
import { montarSeo } from "../sources/dataforseo/test-support";
import { AUDIT_CRAWL_TTL_MS, AUDIT_LAUNCH_GRACE_MS, runAuditStep } from "./audit-job";

const BASE = "api.dataforseo.com/v3/on_page";
const TASK = `POST ${BASE}/task_post`;
const READY = `GET ${BASE}/tasks_ready`;
const PAGES = `POST ${BASE}/pages`;
// La tarea de DataForSEO es única por auditoría: en las pruebas su id es el de la auditoría.
const fx = (n: string, auditId = "") => ({ body: readFileSync(new URL(`../sources/dataforseo/fixtures/${n}`, import.meta.url), "utf8").replaceAll("08021234-0000-0000-0000-000000000001", auditId).replace("__AUDIT__", auditId) });

async function montar(opciones: Parameters<typeof montarSeo>[0] = {}, sustituir: (id: string) => Record<string, string> = () => ({})) {
  // El transporte lee este objeto en cada petición: se completa cuando ya se conoce el id de la auditoría.
  const fixtures: Record<string, ReturnType<typeof fx>> = {};
  const m = await montarSeo({ ...opciones, fixtures });
  const [a] = await ownerDb().insert(seoAudit).values({ workspaceId: m.workspaceId, siteId: m.site.id, maxPages: 50 }).returning({ id: seoAudit.id });
  const SUMMARY = `GET ${BASE}/summary/${a!.id}`;
  const resumen = (n: string) => fx(n, a!.id);
  Object.assign(fixtures, { [TASK]: resumen("on-page-task-post.json"), [READY]: resumen("on-page-tasks-ready.json"), [SUMMARY]: resumen("on-page-summary-finished.json"), [PAGES]: resumen("on-page-pages.json") });
  for (const [clave, nombre] of Object.entries(sustituir(a!.id))) fixtures[clave === "SUMMARY" ? SUMMARY : clave] = resumen(nombre);
  const carga = { workspaceId: m.workspaceId, siteId: m.site.id, auditId: a!.id };
  const audit = async () => (await ownerDb().select().from(seoAudit).where(eq(seoAudit.id, a!.id)))[0]!;
  const ledger = () => ownerDb().select().from(seoCostLedger).where(eq(seoCostLedger.referenceId, a!.id));
  return { ...m, carga, audit, ledger, fixtures };
}

describe("auditoría con DataForSEO On-Page", () => {
  it("lanza, sondea, procesa y termina; guarda problemas, puntuación y coste real", async () => {
    const s = await montar();
    expect(await runAuditStep(s.carga, s.contexto)).toBe("esperar");
    expect(await s.audit()).toMatchObject({ status: "rastreando", providerTaskId: s.carga.auditId });
    const cuerpo = JSON.parse(s.rec.calls.find((c) => c.url.endsWith("task_post"))!.body!)[0];
    expect(cuerpo).toMatchObject({ target: "tienda.es", max_crawl_pages: 50, tag: s.carga.auditId, enable_javascript: false });
    expect(await runAuditStep(s.carga, s.contexto)).toBe("terminada");
    expect(await s.audit()).toMatchObject({ status: "terminada", pagesCrawled: 2, healthScore: 50 });
    const problemas = await ownerDb().select().from(seoIssue).where(eq(seoIssue.siteId, s.site.id));
    expect(problemas.map((p) => p.checkCode).sort()).toEqual(["is_4xx_code", "no_description", "no_title"]);
    const [gasto] = await s.ledger();
    expect(gasto).toMatchObject({ status: "confirmado", actualUsd: "0.032800" });
    expect(await runAuditStep(s.carga, s.contexto)).toBe("omitida");
  });

  it("si el lanzamiento se perdió con reserva abierta, no repite task_post y recupera la tarea por su etiqueta", async () => {
    const s = await montar();
    await ownerDb().insert(seoCostLedger).values({ workspaceId: s.workspaceId, siteId: s.site.id, kind: "auditoria", referenceId: s.carga.auditId, estimatedUsd: "0.5" });
    expect(await runAuditStep(s.carga, s.contexto)).toBe("esperar");
    expect(s.rec.count(TASK)).toBe(0);
    expect(await s.audit()).toMatchObject({ status: "rastreando", providerTaskId: s.carga.auditId });
  });

  it("si la tarea aún no aparece, se pospone con error transitorio y no se paga de nuevo", async () => {
    const s = await montar({}, () => ({ [READY]: "on-page-tasks-ready-vacio.json" }));
    await ownerDb().insert(seoCostLedger).values({ workspaceId: s.workspaceId, siteId: s.site.id, kind: "auditoria", referenceId: s.carga.auditId, estimatedUsd: "0.5" });
    await expect(runAuditStep(s.carga, s.contexto)).rejects.toMatchObject({ code: "transitorio" });
    expect(s.rec.count(TASK)).toBe(0);
    const tarde = () => new Date(Date.now() + AUDIT_LAUNCH_GRACE_MS + 60_000);
    expect(await runAuditStep(s.carga, s.contexto, tarde)).toBe("fallida");
    expect((await s.audit()).errorCode).toBe("lanzamiento_sin_confirmar");
    // Pudo cobrarse: la reserva se confirma con el estimado y no queda colgada.
    expect((await s.ledger())[0]).toMatchObject({ status: "confirmado" });
  });

  it("mientras rastrea espera; pasadas 6 horas queda fallida con código", async () => {
    const s = await montar({}, () => ({ SUMMARY: "on-page-summary-progress.json" }));
    await ownerDb().update(seoAudit).set({ status: "rastreando", providerTaskId: s.carga.auditId }).where(eq(seoAudit.id, s.carga.auditId));
    expect(await runAuditStep(s.carga, s.contexto)).toBe("esperar");
    expect(await runAuditStep(s.carga, s.contexto, () => new Date(Date.now() + AUDIT_CRAWL_TTL_MS + 60_000))).toBe("fallida");
    expect((await s.audit()).errorCode).toBe("rastreo_caducado");
  });

  it("solicitada hace días pero con el rastreo lanzado ahora no nace muerta", async () => {
    // La TTL del rastreo se cuenta desde `crawlingSince`, no desde `requestedAt`: una auditoría encolada
    // mientras el trabajador estaba parado se lanza al arrancar y no se cierra como caducada.
    const s = await montar({}, () => ({ SUMMARY: "on-page-summary-progress.json" }));
    await ownerDb().update(seoAudit).set({
      status: "rastreando",
      providerTaskId: s.carga.auditId,
      crawlingSince: new Date(),
      requestedAt: new Date(Date.now() - 3 * 24 * 3600 * 1000),
    }).where(eq(seoAudit.id, s.carga.auditId));
    expect(await runAuditStep(s.carga, s.contexto, () => new Date(Date.now() + 60_000))).toBe("esperar");
  });

  it("presupuesto insuficiente deja cancelada_por_presupuesto sin salir", async () => {
    const s = await montar({ presupuesto: 0.001 });
    expect(await runAuditStep(s.carga, s.contexto)).toBe("cancelada_por_presupuesto");
    expect(s.rec.count()).toBe(0);
    expect(await s.audit()).toMatchObject({ status: "cancelada_por_presupuesto", errorCode: "presupuesto_agotado" });
  });

  it("con el módulo SEO apagado no sale ninguna petición", async () => {
    const s = await montar({ modulo: false });
    expect(await runAuditStep(s.carga, s.contexto)).toBe("fallida");
    expect(s.rec.count()).toBe(0);
    expect((await s.audit()).errorCode).toBe("modulo_apagado");
    expect(await s.ledger()).toHaveLength(0);
  });

  it("sin cuenta de DataForSEO cierra la auditoría sin reservar ni salir", async () => {
    const s = await montar();
    await ownerDb().delete(providerAccount).where(eq(providerAccount.workspaceId, s.workspaceId));
    expect(await runAuditStep(s.carga, s.contexto)).toBe("fallida");
    expect((await s.audit()).errorCode).toBe("sin_cuenta");
    expect(s.rec.count(TASK)).toBe(0);
    expect(await s.ledger()).toHaveLength(0);
  });

  it("dos pasos simultáneos de la misma auditoría hacen un solo task_post y una sola reserva", async () => {
    const s = await montar();
    const resultados = await Promise.allSettled([runAuditStep(s.carga, s.contexto), runAuditStep(s.carga, s.contexto), runAuditStep(s.carga, s.contexto)]);
    expect(resultados.every((r) => r.status === "fulfilled")).toBe(true);
    expect(s.rec.count(TASK)).toBe(1);
    expect(await s.ledger()).toHaveLength(1);
  });

  it("un 200 sin id de tarea mantiene la reserva y no se repite el cobro", async () => {
    const s = await montar({}, () => ({ [READY]: "on-page-tasks-ready-vacio.json" }));
    s.fixtures[TASK] = { body: JSON.stringify({ status_code: 20000, cost: 0.03, tasks: [{ status_code: 20100, cost: 0.03, result: null }] }) };
    await expect(runAuditStep(s.carga, s.contexto)).rejects.toBeDefined();
    expect(s.rec.count(TASK)).toBe(1);
    expect((await s.ledger())[0]).toMatchObject({ status: "reservado" });
    // El reintento no vuelve a pagar: consulta las tareas listas por su etiqueta.
    await expect(runAuditStep(s.carga, s.contexto)).rejects.toBeDefined();
    expect(s.rec.count(TASK)).toBe(1);
  });
});
