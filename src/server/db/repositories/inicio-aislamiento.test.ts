import { describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, createWorkspace, ownerDb } from "../test/helpers";
import { alertEvent, alertRule } from "../schema/alerts";
import { user } from "../schema/auth";
import { seoAudit, seoIssue } from "../schema/seo";
import type { WorkspaceData } from "../workspace-data";

closeDatabasesAfterAll();

let secuencia = 0;
/** Identificador público válido y distinto en cada llamada (`iss_` + 20 caracteres base32). */
const nuevoPublicId = () =>
  `iss_${(Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).replace(/[^a-z2-7]/g, "a").padEnd(20, "b").slice(0, 20)}`;
const dominio = () => `aislamiento-${Date.now().toString(36)}-${(secuencia += 1)}.ejemplo.com`;

/** Un espacio con una web, una alerta sin ver y un problema SEO abierto. */
async function espacioConDatos(): Promise<{ data: WorkspaceData; siteId: string; alertaId: string; usuarioId: string }> {
  const data = await createWorkspace();
  // El problema guarda quién lo resolvió: la clave foránea exige un usuario real.
  const [usuario] = await ownerDb()
    .insert(user)
    .values({ id: `usuario-${data.workspaceId}`, name: "Prueba", email: `${data.workspaceId}@ejemplo.com`, emailVerified: true, createdAt: new Date(), updatedAt: new Date() })
    .returning();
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
      publicId: nuevoPublicId(),
      fingerprint: `huella-${Date.now()}-${secuencia}`,
      checkCode: "no_title",
      severity: "alta",
      status: "abierto",
      url: `https://${web.domain}/`,
      detail: {},
      firstSeenAuditId: auditoria!.id,
      lastSeenAuditId: auditoria!.id,
    } as never);
  return { data, siteId: web.id, alertaId: evento!.id, usuarioId: usuario!.id };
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

describe("selección global de problemas", () => {
  it("los ids del filtro son solo de la web pedida y respetan el tope", async () => {
    const a = await espacioConDatos();
    const b = await espacioConDatos();

    const propios = await a.data.seoIssues.idsAbiertos(a.siteId, { tope: 10 });
    expect(propios.ids).toHaveLength(1);
    expect(propios.fuera).toBe(0);

    // Los ids de la otra web no salen al pedir los de la primera, ni al revés.
    const ajenos = await a.data.seoIssues.idsAbiertos(b.siteId, { tope: 10 });
    expect(ajenos.ids).toHaveLength(0);

    // Con un tope de cero, todo queda fuera y se avisa.
    const sinTope = await a.data.seoIssues.idsAbiertos(a.siteId, { tope: 0 });
    expect(sinTope.ids).toHaveLength(0);
    expect(sinTope.fuera).toBe(1);
  });

  it("una acción masiva con ids de otra web no modifica nada", async () => {
    const a = await espacioConDatos();
    const b = await espacioConDatos();
    const idsDeB = (await b.data.seoIssues.idsAbiertos(b.siteId, { tope: 10 })).ids;

    const resultado = await a.data.seoIssues.cambiarEstadoLista({ siteId: a.siteId, accion: "resolver", publicIds: idsDeB, usuarioId: a.usuarioId, now: new Date() });
    expect(resultado.actualizados).toBe(0);
    // El problema del otro espacio sigue abierto.
    expect((await b.data.seoIssues.idsAbiertos(b.siteId, { tope: 10 })).ids).toHaveLength(1);

    // Y los propios sí se resuelven.
    const propios = (await a.data.seoIssues.idsAbiertos(a.siteId, { tope: 10 })).ids;
    expect(await a.data.seoIssues.cambiarEstadoLista({ siteId: a.siteId, accion: "resolver", publicIds: propios, usuarioId: a.usuarioId, now: new Date() })).toEqual({ actualizados: 1 });
    expect((await a.data.seoIssues.idsAbiertos(a.siteId, { tope: 10 })).ids).toHaveLength(0);
  });
});

describe("recuentos y orden de la selección y el plan", () => {
  it("«fuera» sale del recuento exacto, no del tamaño de la página", async () => {
    const a = await espacioConDatos();
    const { seoAudit } = await import("../schema/seo");
    const [auditoria] = await ownerDb()
      .insert(seoAudit)
      .values({ workspaceId: a.data.workspaceId, siteId: a.siteId, status: "terminada", maxPages: 10 })
      .returning();
    const marca = Date.now();
    // Tres problemas de contenido (no_title) para pedir dos y dejar uno fuera.
    await ownerDb()
      .insert(seoIssue)
      .values(
        [1, 2, 3].map((n) => ({
          workspaceId: a.data.workspaceId,
          siteId: a.siteId,
          publicId: nuevoPublicId(),
          fingerprint: `f-contenido-${marca}-${n}`,
          checkCode: "no_title",
          severity: "alta",
          status: "abierto",
          url: `https://orden.example.com/${n}-${marca}`,
          detail: {},
          firstSeenAuditId: auditoria!.id,
          lastSeenAuditId: auditoria!.id,
        })),
      );

    expect(await a.data.seoIssues.countAbiertos(a.siteId)).toBe(4);
    const conTope = await a.data.seoIssues.idsAbiertos(a.siteId, { tope: 2 });
    expect(conTope.ids).toHaveLength(2);
    expect(conTope.fuera).toBe(2);
  });

  it("el plan ordena por gravedad real y no por el texto de la columna", async () => {
    const a = await espacioConDatos();
    const { seoAudit } = await import("../schema/seo");
    const [auditoria] = await ownerDb()
      .insert(seoAudit)
      .values({ workspaceId: a.data.workspaceId, siteId: a.siteId, status: "terminada", maxPages: 10 })
      .returning();
    const marca = Date.now();
    const alta = (n: number, severity: string) => ({
      workspaceId: a.data.workspaceId,
      siteId: a.siteId,
      publicId: nuevoPublicId(),
      fingerprint: `f-${severity}-${marca}-${n}`,
      checkCode: "no_image_alt",
      severity,
      status: "abierto",
      url: `https://orden.example.com/${severity}-${n}-${marca}`,
      detail: {},
      firstSeenAuditId: auditoria!.id,
      lastSeenAuditId: auditoria!.id,
    });
    await ownerDb().insert(seoIssue).values([alta(1, "baja"), alta(2, "critica"), alta(3, "media")]);

    const filas = await a.data.seoIssues.abiertosParaPlan(a.siteId, 10);
    // Con el orden por texto saldría «alta, baja, critica»; el correcto es crítica primero.
    // El problema sembrado por el espacio es «alta»: el orden correcto es crítica, alta, media, baja.
    expect(filas.slice(0, 4).map((f) => f.severity)).toEqual(["critica", "alta", "media", "baja"]);
  });
});
