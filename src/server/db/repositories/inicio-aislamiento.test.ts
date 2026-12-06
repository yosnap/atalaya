import { describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, createWorkspace, ownerDb } from "../test/helpers";
import { alertEvent, alertRule } from "../schema/alerts";
import { seoAudit, seoIssue } from "../schema/seo";
import type { WorkspaceData } from "../workspace-data";

closeDatabasesAfterAll();

let secuencia = 0;
const dominio = () => `aislamiento-${Date.now().toString(36)}-${(secuencia += 1)}.ejemplo.com`;

/** Un espacio con una web, una alerta sin ver y un problema SEO abierto. */
async function espacioConDatos(): Promise<{ data: WorkspaceData; siteId: string; alertaId: string }> {
  const data = await createWorkspace();
  const web = await data.sites.create({ name: "Web de aislamiento", domain: dominio() });
  const [regla] = await ownerDb()
    .insert(alertRule)
    .values({
      workspaceId: data.workspaceId,
      siteId: web.id,
      kind: "umbral",
      source: "ga4",
      metric: "sesiones",
      operator: "menor",
      threshold: 1,
      state: "activa",
      builtin: false,
    } as never)
    .returning();
  const [evento] = await ownerDb()
    .insert(alertEvent)
    .values({
      workspaceId: data.workspaceId,
      siteId: web.id,
      ruleId: regla!.id,
      state: "abierta",
      code: "umbral_no_alcanzado",
      periodEvaluated: "2026-12-05",
      values: {},
    })
    .returning();
  const [auditoria] = await ownerDb()
    .insert(seoAudit)
    .values({ workspaceId: data.workspaceId, siteId: web.id, status: "terminada", maxPages: 10 })
    .returning();
  await ownerDb()
    .insert(seoIssue)
    .values({
      workspaceId: data.workspaceId,
      siteId: web.id,
      publicId: `iss_${(Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^a-z2-7]/g, "a").padEnd(20, "b").slice(0, 20)}`,
      fingerprint: `huella-${Date.now()}-${secuencia}`,
      checkCode: "no_title",
      severity: "alta",
      status: "abierto",
      url: `https://${web.domain}/`,
      detail: {},
      firstSeenAuditId: auditoria!.id,
      lastSeenAuditId: auditoria!.id,
    } as never);
  return { data, siteId: web.id, alertaId: evento!.id };
}

describe("consultas de espacio de la portada", () => {
  it("cada espacio ve solo sus alertas y sus problemas", async () => {
    const a = await espacioConDatos();
    const b = await espacioConDatos();

    expect(await a.data.alerts.events.countUnseenBySite()).toEqual(new Map([[a.siteId, 1]]));
    expect((await a.data.alerts.events.listRecentByWorkspace(8)).map((c) => c.siteId)).toEqual([a.siteId]);
    expect((await b.data.alerts.events.listRecentByWorkspace(8)).map((c) => c.siteId)).toEqual([b.siteId]);

    const cuentaA = await a.data.seoIssues.openCountsBySite([a.siteId, b.siteId]);
    // Se piden los dos ids, pero el del otro espacio se descarta: solo queda el propio.
    expect([...cuentaA.entries()]).toEqual([[a.siteId, { critica: 0, alta: 1, media: 0, baja: 0 }]]);
    // El id del otro espacio no aparece ni siquiera con ceros.
    expect(cuentaA.has(b.siteId)).toBe(false);
  });

  it("marcar como vistas no toca las alertas de otro espacio", async () => {
    const a = await espacioConDatos();
    const b = await espacioConDatos();

    expect(await a.data.alerts.events.markSeenByWorkspace([b.alertaId])).toBe(0);
    expect((await b.data.alerts.events.countUnseenBySite()).get(b.siteId)).toBe(1);
    // Las propias sí se marcan.
    expect(await a.data.alerts.events.markSeenByWorkspace([a.alertaId])).toBe(1);
    expect((await a.data.alerts.events.countUnseenBySite()).get(a.siteId)).toBeUndefined();
  });
});
