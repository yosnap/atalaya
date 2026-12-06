import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { user } from "../db/schema/auth";
import { seoAudit, seoIssue } from "../db/schema/seo";
import { closeDatabasesAfterAll, createWorkspace, ownerDb, workerDb } from "../db/test/helpers";
import { applyAuditIssues } from "./issue-store";
import { analyzeAudit, healthScoreOf, issueFingerprint, issuePublicId, normalizeIssueUrl, parseAuditPage, type AuditPage } from "./issues";

closeDatabasesAfterAll();

const pagina = (url: string, checks: Record<string, boolean>, extra: Record<string, unknown> = {}): AuditPage => parseAuditPage({ url, resource_type: "html", status_code: 200, checks, ...extra })!;

async function montar() {
  const data = await createWorkspace();
  const site = await data.sites.create({ name: "Tienda", domain: "tienda.es" });
  const auditoria = async (status = "terminada") => {
    const [fila] = await ownerDb().insert(seoAudit).values({ workspaceId: data.workspaceId, siteId: site.id, status, maxPages: 50 }).returning({ id: seoAudit.id });
    return fila!.id;
  };
  const aplicar = (auditId: string, paginas: AuditPage[]) => applyAuditIssues(workerDb(), { workspaceId: data.workspaceId, siteId: site.id, auditId }, analyzeAudit(site.id, paginas));
  const filas = () => ownerDb().select().from(seoIssue).where(and(eq(seoIssue.workspaceId, data.workspaceId), eq(seoIssue.siteId, site.id)));
  return { data, site, auditoria, aplicar, filas };
}

describe("identificador estable de problemas", () => {
  it("URLs equivalentes dan la misma huella y el mismo id", () => {
    const a = issueFingerprint("s1", "no_title", "HTTPS://Tienda.ES/Zapatos/?b=2&a=1#parte");
    const b = issueFingerprint("s1", "no_title", "https://tienda.es/Zapatos?a=1&b=2");
    expect(a).toBe(b);
    expect(issuePublicId(a)).toBe(issuePublicId(b));
    expect(issuePublicId(a)).toMatch(/^iss_[a-z2-7]{20}$/);
    expect(normalizeIssueUrl("https://tienda.es/")).toBe("https://tienda.es/");
  });

  it("webs o comprobaciones distintas nunca coinciden", () => {
    const base = issueFingerprint("s1", "no_title", "https://tienda.es/");
    expect(issueFingerprint("s2", "no_title", "https://tienda.es/")).not.toBe(base);
    expect(issueFingerprint("s1", "no_description", "https://tienda.es/")).not.toBe(base);
    expect(issuePublicId(issueFingerprint("s2", "no_title", "https://tienda.es/"))).not.toBe(issuePublicId(base));
  });

  it("agrupa comprobaciones desconocidas en «otro» y ni las informativas ni las ok cuentan", () => {
    const r = analyzeAudit("s1", [pagina("https://tienda.es/", { no_title: false, comprobacion_nueva: true, is_broken: true, has_html_doctype: true })]);
    expect(r.issues.map((i) => i.checkCode)).toEqual(["otro"]);
    expect(r.unknownCodes).toEqual(["comprobacion_nueva"]);
  });

  it("la puntuación resta por páginas con problemas críticos y altos", () => {
    expect(healthScoreOf(0, 0, 0)).toBeNull();
    expect(healthScoreOf(10, 0, 0)).toBe(100);
    expect(healthScoreOf(10, 2, 2)).toBe(70);
    expect(healthScoreOf(2, 2, 2)).toBe(0);
    const r = analyzeAudit("s1", [pagina("https://tienda.es/a", { is_4xx_code: true }), pagina("https://tienda.es/b", { no_title: true }), pagina("https://tienda.es/c", { no_description: true }), pagina("https://tienda.es/d", {})]);
    expect(r.healthScore).toBe(63);
  });
});

describe("problemas entre auditorías", () => {
  it("el mismo problema en dos auditorías conserva el id; reprocesar no duplica", async () => {
    const s = await montar();
    const p = [pagina("https://tienda.es/a", { no_title: true })];
    const a1 = await s.auditoria();
    await s.aplicar(a1, p);
    const [primero] = await s.filas();
    const a2 = await s.auditoria();
    const r = await s.aplicar(a2, p);
    await s.aplicar(a2, p);
    const filas = await s.filas();
    expect(r).toMatchObject({ inserted: 0, updated: 1 });
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ publicId: primero!.publicId, firstSeenAuditId: a1, lastSeenAuditId: a2, status: "abierto" });
  });

  it("el que desaparece pasa a resuelto y, si reaparece, se reabre con el mismo id", async () => {
    const s = await montar();
    const mala = [pagina("https://tienda.es/a", { no_title: true })];
    const a1 = await s.auditoria();
    await s.aplicar(a1, mala);
    const [orig] = await s.filas();
    const a2 = await s.auditoria();
    expect(await s.aplicar(a2, [pagina("https://tienda.es/a", {})])).toMatchObject({ resolved: 1 });
    expect((await s.filas())[0]).toMatchObject({ status: "resuelto" });
    expect((await s.filas())[0]!.resolvedAt).not.toBeNull();
    const a3 = await s.auditoria();
    expect(await s.aplicar(a3, mala)).toMatchObject({ reopened: 1 });
    const [final] = await s.filas();
    expect(final).toMatchObject({ publicId: orig!.publicId, status: "abierto", resolvedAt: null });
  });

  it("los espacios no se ven entre sí: la misma URL en dos webs da ids distintos", async () => {
    const a = await montar();
    const b = await montar();
    const p = [pagina("https://tienda.es/a", { no_title: true })];
    await a.aplicar(await a.auditoria(), p);
    await b.aplicar(await b.auditoria(), p);
    expect((await a.filas())[0]!.publicId).not.toBe((await b.filas())[0]!.publicId);
    await expect(a.aplicar(await b.auditoria(), p)).rejects.toThrow();
  });
});

describe("transiciones de la auditoría con ignorado y resolución manual", () => {
  const cuandoIgnorado = new Date("2026-01-01T00:00:00Z");

  it("un ignorado que reaparece se mantiene ignorado, se refresca y cuenta como ignorado", async () => {
    const s = await montar();
    const mala = [pagina("https://tienda.es/a", { no_title: true })];
    await s.aplicar(await s.auditoria(), mala);
    const [fila] = await s.filas();
    await ownerDb().update(seoIssue).set({ status: "ignorado", ignoredAt: cuandoIgnorado }).where(eq(seoIssue.id, fila!.id));
    const a2 = await s.auditoria();
    const r = await s.aplicar(a2, mala);
    expect(r).toMatchObject({ inserted: 0, ignored: 1, reopened: 0, updated: 0 });
    const [final] = await s.filas();
    expect(final).toMatchObject({ status: "ignorado", lastSeenAuditId: a2 });
    expect(final!.ignoredAt).toEqual(cuandoIgnorado);
    // Queda marcada como «aún detectada»: la última detección es posterior a ignorarla.
    expect(final!.lastSeenAt.getTime()).toBeGreaterThan(cuandoIgnorado.getTime());
  });

  it("un resuelto manualmente que reaparece se reabre y limpia resolvedBy", async () => {
    const s = await montar();
    const mala = [pagina("https://tienda.es/a", { no_title: true })];
    await s.aplicar(await s.auditoria(), mala);
    const gestorId = `gestor-${randomUUID()}`;
    await ownerDb().insert(user).values({ id: gestorId, name: "Gestor", email: `${gestorId}@ejemplo.com` });
    const [fila] = await s.filas();
    await ownerDb().update(seoIssue).set({ status: "resuelto", resolvedAt: cuandoIgnorado, resolvedBy: gestorId }).where(eq(seoIssue.id, fila!.id));
    const a2 = await s.auditoria();
    const r = await s.aplicar(a2, mala);
    expect(r).toMatchObject({ reopened: 1 });
    const [final] = await s.filas();
    expect(final).toMatchObject({ status: "abierto", resolvedAt: null, resolvedBy: null });
  });

  it("la resolución automática no escribe resolvedBy", async () => {
    const s = await montar();
    await s.aplicar(await s.auditoria(), [pagina("https://tienda.es/a", { no_title: true })]);
    await s.aplicar(await s.auditoria(), [pagina("https://tienda.es/a", {})]);
    const [final] = await s.filas();
    expect(final).toMatchObject({ status: "resuelto", resolvedBy: null });
    expect(final!.resolvedAt).not.toBeNull();
  });
});

describe("acciones manuales sobre problemas", () => {
  async function usuario(): Promise<string> {
    const id = `gestor-${randomUUID()}`;
    await ownerDb().insert(user).values({ id, name: "Gestor", email: `${id}@ejemplo.com` });
    return id;
  }

  it("resolver un problema abierto lo marca con quién y cuándo", async () => {
    const s = await montar();
    await s.aplicar(await s.auditoria(), [pagina("https://tienda.es/a", { no_title: true })]);
    const [fila] = await s.filas();
    const uid = await usuario();
    const ahora = new Date("2026-06-01T12:00:00Z");
    const r = await s.data.seoIssues.cambiarEstado({ siteId: s.site.id, accion: "resolver", publicId: fila!.publicId, usuarioId: uid, now: ahora });
    expect(r).toEqual({ actualizados: 1, hayMas: false });
    const [final] = await s.filas();
    expect(final).toMatchObject({ status: "resuelto", resolvedBy: uid });
    expect(final!.resolvedAt).toEqual(ahora);
  });

  it("ignorar un problema abierto lo marca y deshacer lo devuelve a abierto", async () => {
    const s = await montar();
    await s.aplicar(await s.auditoria(), [pagina("https://tienda.es/a", { no_title: true })]);
    const [fila] = await s.filas();
    const uid = await usuario();
    await s.data.seoIssues.cambiarEstado({ siteId: s.site.id, accion: "ignorar", publicId: fila!.publicId, usuarioId: uid, now: new Date("2026-06-01T12:00:00Z") });
    expect((await s.filas())[0]).toMatchObject({ status: "ignorado", ignoredBy: uid });
    const r = await s.data.seoIssues.cambiarEstado({ siteId: s.site.id, accion: "deshacer", publicId: fila!.publicId, usuarioId: uid, now: new Date() });
    expect(r).toEqual({ actualizados: 1, hayMas: false });
    expect((await s.filas())[0]).toMatchObject({ status: "abierto", ignoredBy: null, ignoredAt: null });
  });

  it("una acción condicional no pisa un problema que ya cambió de estado", async () => {
    const s = await montar();
    await s.aplicar(await s.auditoria(), [pagina("https://tienda.es/a", { no_title: true })]);
    const [fila] = await s.filas();
    await s.data.seoIssues.cambiarEstado({ siteId: s.site.id, accion: "resolver", publicId: fila!.publicId, usuarioId: await usuario(), now: new Date() });
    const r = await s.data.seoIssues.cambiarEstado({ siteId: s.site.id, accion: "resolver", publicId: fila!.publicId, usuarioId: await usuario(), now: new Date() });
    expect(r.actualizados).toBe(0);
  });

  it("el lote resuelve los abiertos de un grupo y respeta el tope", async () => {
    const s = await montar();
    const paginas = [pagina("https://tienda.es/a", { no_title: true }), pagina("https://tienda.es/b", { no_title: true }), pagina("https://tienda.es/c", { no_description: true })];
    await s.aplicar(await s.auditoria(), paginas);
    const uid = await usuario();
    const r = await s.data.seoIssues.cambiarEstado({ siteId: s.site.id, accion: "resolver", checkCode: "no_title", usuarioId: uid, now: new Date(), tope: 1 });
    expect(r).toEqual({ actualizados: 1, hayMas: true });
    const filas = await s.filas();
    const noTitle = filas.filter((f) => f.checkCode === "no_title");
    expect(noTitle.filter((f) => f.status === "resuelto")).toHaveLength(1);
    expect(noTitle.filter((f) => f.status === "abierto")).toHaveLength(1);
    expect(filas.find((f) => f.checkCode === "no_description")!.status).toBe("abierto");
  });
});

describe("plan de acción (repositorio)", () => {
  it("abiertosParaPlan respeta el tope y no trae el detalle crudo", async () => {
    const s = await montar();
    await s.aplicar(await s.auditoria(), [
      pagina("https://tienda.es/a", { no_title: true }),
      pagina("https://tienda.es/b", { no_title: true }),
      pagina("https://tienda.es/c", { no_title: true }),
    ]);
    const plan = await s.data.seoIssues.abiertosParaPlan(s.site.id, 2);
    expect(plan).toHaveLength(2);
    expect(plan[0]).not.toHaveProperty("detail");
    expect(plan[0]!.checkCode).toBe("no_title");
  });
});

describe("detalle de auditoría (repositorio)", () => {
  it("getAudit devuelve la auditoría de su web y desde otro espacio no existe", async () => {
    const a = await montar();
    const idAuditoria = await a.auditoria();
    const propia = await a.data.seo.getAudit(a.site.id, idAuditoria);
    expect(propia?.id).toBe(idAuditoria);
    const b = await montar();
    const ajena = await b.data.seo.getAudit(a.site.id, idAuditoria);
    expect(ajena).toBeUndefined();
  });

  it("list con auditId trae los problemas hallados o redetectados en esa auditoría", async () => {
    const s = await montar();
    const a1 = await s.auditoria();
    const a2 = await s.auditoria();
    await s.aplicar(a1, [pagina("https://tienda.es/a", { no_title: true })]);
    await s.aplicar(a2, [pagina("https://tienda.es/a", { no_title: true }), pagina("https://tienda.es/b", { no_description: true })]);
    const enA1 = await s.data.seoIssues.list(s.site.id, { auditId: a1, limit: 50 });
    expect(enA1.items.map((i) => i.checkCode)).toEqual(["no_title"]);
    const enA2 = await s.data.seoIssues.list(s.site.id, { auditId: a2, limit: 50 });
    expect(enA2.items.map((i) => i.checkCode)).toEqual(["no_title", "no_description"]);
  });
});

describe("los recuentos de abiertos excluyen resueltos e ignorados", () => {
  // Resumen, informes, REST, MCP y el contexto del asesor cuentan los abiertos con openCounts; aquí se fija
  // que «ignorado» y «resuelto» no cuentan como abiertos (criterio de aceptación 11 de la fase 10).
  it("openCounts solo cuenta los problemas abiertos", async () => {
    const s = await montar();
    await s.aplicar(await s.auditoria(), [
      pagina("https://tienda.es/a", { no_title: true }),
      pagina("https://tienda.es/b", { no_title: true }),
      pagina("https://tienda.es/c", { no_description: true }),
    ]);
    const abiertos = async () => Object.values(await s.data.seoIssues.openCounts(s.site.id)).reduce((a, b) => a + b, 0);
    expect(await abiertos()).toBe(3);
    const filas = await s.filas();
    await ownerDb().update(seoIssue).set({ status: "resuelto" }).where(eq(seoIssue.id, filas[0]!.id));
    expect(await abiertos()).toBe(2);
    await ownerDb().update(seoIssue).set({ status: "ignorado" }).where(eq(seoIssue.id, filas[1]!.id));
    expect(await abiertos()).toBe(1);
  });
});
