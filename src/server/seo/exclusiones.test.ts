import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { seoAudit, seoIssue } from "../db/schema/seo";
import { seoPage } from "../db/schema/crawler";
import { closeDatabasesAfterAll, createWorkspace, ownerDb, webDb, workerDb } from "../db/test/helpers";
import { anadirExclusiones, leerExclusionesDeWeb, quitarExclusion } from "./exclusiones";
import { applyAuditIssues, aplicarExclusiones } from "./issue-store";
import { analyzeAudit, parseAuditPage, type AuditPage } from "./issues";

closeDatabasesAfterAll();

const pag = (url: string, checks: Record<string, boolean>, extra: Record<string, unknown> = {}): AuditPage => parseAuditPage({ url, resource_type: "html", status_code: 200, checks, ...extra })!;

async function montar() {
  const data = await createWorkspace();
  const site = await data.sites.create({ name: "Tienda", domain: "tienda.es" });
  const ids = { workspaceId: data.workspaceId, siteId: site.id };
  const [a] = await ownerDb().insert(seoAudit).values({ ...ids, status: "terminada", maxPages: 50, finishedAt: new Date() }).returning({ id: seoAudit.id });
  const aplicar = (paginas: AuditPage[], exclusiones: string[] = []) => applyAuditIssues(workerDb(), { ...ids, auditId: a!.id, exclusiones }, analyzeAudit(site.id, paginas));
  const filas = () => ownerDb().select().from(seoIssue).where(and(eq(seoIssue.workspaceId, ids.workspaceId), eq(seoIssue.siteId, ids.siteId)));
  const estado = async (url: string, check: string) => (await filas()).find((f) => f.url.endsWith(url) && f.checkCode === check)?.status;
  return { ids, a: a!.id, aplicar, filas, estado };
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
    const r = await aplicarExclusiones(webDb(), m.ids, ["/recursos/r/*"]);
    expect(r.excluidos).toBe(1);
    expect(await m.estado("/recursos/r/uno", "no_title")).toBe("excluido");
    expect(await m.estado("/otra", "no_title")).toBe("abierto");
    const r2 = await aplicarExclusiones(webDb(), m.ids, []);
    expect(r2.reabiertos).toBe(1);
    expect(await m.estado("/recursos/r/uno", "no_title")).toBe("abierto");
    expect((await m.filas()).length).toBe(antes);
  });

  it("lo ignorado a mano se respeta", async () => {
    const m = await montar();
    await m.aplicar([pag("https://tienda.es/a", { no_title: true })]);
    await ownerDb().update(seoIssue).set({ status: "ignorado" }).where(eq(seoIssue.workspaceId, m.ids.workspaceId));
    await aplicarExclusiones(webDb(), m.ids, ["/a"]);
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
