import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { seoAuditCheckCount, seoPage } from "../db/schema/crawler";
import { seoAudit } from "../db/schema/seo";
import { ownerDb, workerDb } from "../db/test/helpers";
import { montarSeo } from "../sources/dataforseo/test-support";
import { construirDetalle } from "./crawler-detail";
import { guardarDetalleRastreo, podarDetalleAntiguo } from "./crawler-persist";

async function auditoria(workspaceId: string, siteId: string, finishedAt: Date) {
  const [a] = await ownerDb().insert(seoAudit).values({ workspaceId, siteId, maxPages: 10, status: "terminada", finishedAt }).returning({ id: seoAudit.id });
  return a!.id;
}
const detalleDe = (ids: { workspaceId: string; siteId: string; auditId: string }) =>
  construirDetalle({ ids, dominio: "tienda.es", paginas: [{ url: "https://tienda.es/", resource_type: "html", checks: { no_title: true } }], enlaces: [{ type: "anchor", page_from: "https://tienda.es/", page_to: "https://tienda.es/x" }], recursos: [] });

describe("persistencia del detalle del rastreo", () => {
  it("poda el detalle de las auditorías antiguas, conserva las dos últimas y el recuento por regla de todas", async () => {
    const m = await montarSeo({ fixtures: {} });
    const ids = [];
    for (let i = 0; i < 3; i++) {
      const auditId = await auditoria(m.workspaceId, m.site.id, new Date(Date.UTC(2026, 11, 1 + i)));
      await guardarDetalleRastreo(workerDb(), { workspaceId: m.workspaceId, siteId: m.site.id, auditId }, detalleDe({ workspaceId: m.workspaceId, siteId: m.site.id, auditId }), new Date(), false);
      ids.push(auditId);
    }
    expect(await podarDetalleAntiguo(workerDb(), m.workspaceId, m.site.id)).toBe(1);
    const paginas = async (id: string) => (await ownerDb().select().from(seoPage).where(eq(seoPage.auditId, id))).length;
    expect([await paginas(ids[0]!), await paginas(ids[1]!), await paginas(ids[2]!)]).toEqual([0, 1, 1]);
    expect(await ownerDb().select().from(seoAuditCheckCount).where(eq(seoAuditCheckCount.auditId, ids[0]!))).toHaveLength(1);
    expect((await ownerDb().select().from(seoAudit).where(eq(seoAudit.id, ids[0]!)))[0]!.detalleGuardadoAt).toBeNull();
    expect(await podarDetalleAntiguo(workerDb(), m.workspaceId, m.site.id)).toBe(0);
  });

  it("una auditoría en curso no se poda y otra web no se toca", async () => {
    const m = await montarSeo({ fixtures: {} });
    const otra = await montarSeo({ fixtures: {} });
    const [viva] = await ownerDb().insert(seoAudit).values({ workspaceId: m.workspaceId, siteId: m.site.id, maxPages: 10, status: "procesando" }).returning({ id: seoAudit.id });
    await guardarDetalleRastreo(workerDb(), { workspaceId: m.workspaceId, siteId: m.site.id, auditId: viva!.id }, detalleDe({ workspaceId: m.workspaceId, siteId: m.site.id, auditId: viva!.id }), new Date(), false);
    const ajena = await auditoria(otra.workspaceId, otra.site.id, new Date());
    await guardarDetalleRastreo(workerDb(), { workspaceId: otra.workspaceId, siteId: otra.site.id, auditId: ajena }, detalleDe({ workspaceId: otra.workspaceId, siteId: otra.site.id, auditId: ajena }), new Date(), false);
    await podarDetalleAntiguo(workerDb(), m.workspaceId, m.site.id);
    expect(await ownerDb().select().from(seoPage).where(eq(seoPage.auditId, viva!.id))).toHaveLength(1);
    expect(await ownerDb().select().from(seoPage).where(eq(seoPage.auditId, ajena))).toHaveLength(1);
  });

  it("un fallo a mitad deja lo anterior intacto", async () => {
    const m = await montarSeo({ fixtures: {} });
    const auditId = await auditoria(m.workspaceId, m.site.id, new Date());
    const ids = { workspaceId: m.workspaceId, siteId: m.site.id, auditId };
    await guardarDetalleRastreo(workerDb(), ids, detalleDe(ids), new Date(), false);
    const roto = detalleDe(ids);
    roto.origenesEnlace.push({ ...roto.origenesEnlace[0]!, linkId: "00000000-0000-0000-0000-000000000000" });
    await expect(guardarDetalleRastreo(workerDb(), ids, roto, new Date(), false)).rejects.toBeDefined();
    expect(await ownerDb().select().from(seoPage).where(eq(seoPage.auditId, auditId))).toHaveLength(1);
  });
});
