import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { user } from "../db/schema/auth";
import { seoAudit, seoIssue } from "../db/schema/seo";
import { seoPage, seoSiteExclusion } from "../db/schema/crawler";
import { closeDatabasesAfterAll, createWorkspace, ownerDb, webDb, workerDb } from "../db/test/helpers";
import { anadirExclusiones, ExclusionNoEncontradaError, ExclusionesLimiteError, leerExclusionesDeWeb, quitarExclusion } from "./exclusiones";
import { applyAuditIssues, aplicarExclusiones } from "./issue-store";
import { analyzeAudit, parseAuditPage, type AuditPage } from "./issues";

closeDatabasesAfterAll();

const pag = (url: string, checks: Record<string, boolean>, extra: Record<string, unknown> = {}): AuditPage => parseAuditPage({ url, resource_type: "html", status_code: 200, checks, ...extra })!;

async function montar() {
  const data = await createWorkspace();
  const site = await data.sites.create({ name: "Tienda", domain: "tienda.es" });
  const ids = { workspaceId: data.workspaceId, siteId: site.id };
  const [a] = await ownerDb().insert(seoAudit).values({ ...ids, status: "terminada", maxPages: 50, finishedAt: new Date() }).returning({ id: seoAudit.id });
  const regla = (pattern: string, active = true) => ownerDb().insert(seoSiteExclusion).values({ ...ids, pattern, active });
  const aplicar = async (paginas: AuditPage[], exclusiones: string[] = []) => {
    for (const p of exclusiones) await regla(p);
    return applyAuditIssues(workerDb(), { ...ids, auditId: a!.id }, analyzeAudit(site.id, paginas));
  };
  const filas = () => ownerDb().select().from(seoIssue).where(and(eq(seoIssue.workspaceId, ids.workspaceId), eq(seoIssue.siteId, ids.siteId)));
  const estado = async (url: string, check: string) => (await filas()).find((f) => f.url.endsWith(url) && f.checkCode === check)?.status;
  return { data, site, ids, a: a!.id, aplicar, regla, filas, estado };
}

describe("exclusiones de contenido", () => {
  it("una URL excluida no genera problemas de contenido pero sí los técnicos", async () => {
    const m = await montar();
    await m.aplicar([pag("https://tienda.es/aviso-legal", { no_title: true, is_broken: true }), pag("https://tienda.es/otra", { no_title: true })], ["/aviso-legal"]);
    expect(await m.estado("/aviso-legal", "no_title")).toBe("excluido");
    expect(await m.estado("/otra", "no_title")).toBe("abierto");
  });

  it("aplicar una regla marca como excluidos los abiertos y quitarla los reabre, sin borrar filas", async () => {
    const m = await montar();
    await m.aplicar([pag("https://tienda.es/recursos/r/uno", { no_title: true }), pag("https://tienda.es/otra", { no_title: true })]);
    const antes = (await m.filas()).length;
    await m.regla("/recursos/r/*");
    const r = await aplicarExclusiones(webDb(), m.ids);
    expect(r.excluidos).toBe(1);
    expect(await m.estado("/recursos/r/uno", "no_title")).toBe("excluido");
    expect(await m.estado("/otra", "no_title")).toBe("abierto");
    await ownerDb().update(seoSiteExclusion).set({ active: false }).where(eq(seoSiteExclusion.siteId, m.ids.siteId));
    const r2 = await aplicarExclusiones(webDb(), m.ids);
    expect(r2.reabiertos).toBe(1);
    expect(await m.estado("/recursos/r/uno", "no_title")).toBe("abierto");
    expect((await m.filas()).length).toBe(antes);
  });

  it("lo ignorado a mano se respeta", async () => {
    const m = await montar();
    await m.aplicar([pag("https://tienda.es/a", { no_title: true })]);
    await ownerDb().update(seoIssue).set({ status: "ignorado" }).where(eq(seoIssue.workspaceId, m.ids.workspaceId));
    await m.regla("/a");
    await aplicarExclusiones(webDb(), m.ids);
    expect(await m.estado("/a", "no_title")).toBe("ignorado");
  });

  it("una página no indexable no cuenta sus problemas de contenido", async () => {
    const m = await montar();
    await m.aplicar([pag("https://tienda.es/n", { no_title: true }, { status_code: 404 }), pag("https://tienda.es/ok", { no_title: true })]);
    expect(await m.estado("/n", "no_title")).toBe("excluido");
    expect(await m.estado("/ok", "no_title")).toBe("abierto");
  });
});

describe("reglas por web", () => {
  it("añadir, sugerir páginas legales del rastreo y quitar una regla (queda desactivada)", async () => {
    const m = await montar();
    await ownerDb().insert(seoPage).values([
      { ...m.ids, auditId: m.a, position: 1, url: "https://tienda.es/aviso-legal", statusCode: 200 },
      { ...m.ids, auditId: m.a, position: 2, url: "https://tienda.es/otra", statusCode: 200 },
    ]);
    await m.aplicar([pag("https://tienda.es/aviso-legal", { no_title: true })]);
    const antes = await leerExclusionesDeWeb(webDb(), m.ids);
    expect(antes.legalesSugeridas).toEqual(["/aviso-legal"]);
    const r = await anadirExclusiones(webDb(), m.ids, { legales: true });
    expect(r).toMatchObject({ anadidas: 1, excluidos: 1 });
    const despues = await leerExclusionesDeWeb(webDb(), m.ids);
    expect(despues.legalesSugeridas).toEqual([]);
    expect(despues.reglas.map((x) => x.patron)).toEqual(["/aviso-legal"]);
    expect(despues.problemasExcluidos).toBe(1);
    const q = await quitarExclusion(webDb(), m.ids, despues.reglas[0]!.id);
    expect(q.reabiertos).toBe(1);
    expect((await leerExclusionesDeWeb(webDb(), m.ids)).reglas).toHaveLength(0);
  });

  it("no mezcla reglas entre webs", async () => {
    const a = await montar();
    const b = await montar();
    await anadirExclusiones(webDb(), a.ids, { patron: "/x", legales: false });
    expect((await leerExclusionesDeWeb(webDb(), b.ids)).reglas).toHaveLength(0);
  });
});

describe("concurrencia y estados con reglas", () => {
  it("una auditoría que espera el cerrojo aplica las reglas añadidas mientras esperaba", async () => {
    const m = await montar();
    let auditoria: Promise<unknown> = Promise.resolve();
    await ownerDb().transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`seo_issue:${m.ids.siteId}`}))`);
      auditoria = m.aplicar([pag("https://tienda.es/legal", { no_title: true })]);
      await new Promise((r) => setTimeout(r, 300));
      await tx.insert(seoSiteExclusion).values({ ...m.ids, pattern: "/legal" });
    });
    await auditoria;
    expect(await m.estado("/legal", "no_title")).toBe("excluido");
  });

  it("deshacer un ignorado cuya URL cumple una regla lo deja excluido, no abierto", async () => {
    const m = await montar();
    await m.aplicar([pag("https://tienda.es/legal", { no_title: true })]);
    const [fila] = await m.filas();
    const uid = randomUUID();
    await ownerDb().insert(user).values({ id: uid, name: "Gestor", email: `${uid}@ejemplo.com` });
    await ownerDb().update(seoIssue).set({ status: "ignorado" }).where(eq(seoIssue.id, fila!.id));
    await m.regla("/legal");
    const r = await m.data.seoIssues.cambiarEstado({ siteId: m.ids.siteId, accion: "deshacer", publicId: fila!.publicId, usuarioId: uid, now: new Date() });
    expect(r.actualizados).toBe(1);
    expect(await m.estado("/legal", "no_title")).toBe("excluido");
  });

  it("los contadores de la auditoría no cuentan dos veces un ignorado que reaparece", async () => {
    const m = await montar();
    await m.aplicar([pag("https://tienda.es/legal", { no_title: true })]);
    await ownerDb().update(seoIssue).set({ status: "ignorado" }).where(eq(seoIssue.workspaceId, m.ids.workspaceId));
    await m.regla("/legal");
    const r = await applyAuditIssues(workerDb(), { ...m.ids, auditId: m.a }, analyzeAudit(m.site.id, [pag("https://tienda.es/legal", { no_title: true })]));
    expect(r).toMatchObject({ ignored: 1, excluded: 0, open: 0 });
  });

  it("dos altas simultáneas no superan el tope de reglas", async () => {
    const m = await montar();
    for (let i = 0; i < 99; i++) await m.regla(`/r${i}`);
    const resultados = await Promise.allSettled([
      anadirExclusiones(webDb(), m.ids, { patron: "/nueva-a", legales: false }),
      anadirExclusiones(webDb(), m.ids, { patron: "/nueva-b", legales: false }),
    ]);
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rechazada = resultados.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rechazada.reason).toBeInstanceOf(ExclusionesLimiteError);
    expect((await leerExclusionesDeWeb(webDb(), m.ids)).reglas).toHaveLength(100);
  });

  it("quitar una regla inexistente o de otra web falla con un error claro", async () => {
    const a = await montar();
    const b = await montar();
    await anadirExclusiones(webDb(), b.ids, { patron: "/x", legales: false });
    const reglaDeB = (await leerExclusionesDeWeb(webDb(), b.ids)).reglas[0]!;
    await expect(quitarExclusion(webDb(), a.ids, reglaDeB.id)).rejects.toBeInstanceOf(ExclusionNoEncontradaError);
    await expect(quitarExclusion(webDb(), a.ids, "00000000-0000-4000-8000-000000000000")).rejects.toBeInstanceOf(ExclusionNoEncontradaError);
    expect((await leerExclusionesDeWeb(webDb(), b.ids)).reglas).toHaveLength(1);
  });

  it("un id de un problema excluido no sale de byPublicIds", async () => {
    const m = await montar();
    await m.aplicar([pag("https://tienda.es/legal", { no_title: true })], ["/legal"]);
    const [fila] = await m.filas();
    expect(await m.data.seoIssues.byPublicIds(m.ids.siteId, [fila!.publicId])).toEqual([]);
  });
});
