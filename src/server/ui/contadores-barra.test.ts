import { describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, createWorkspace, ownerDb } from "../db/test/helpers";
import { alertEvent, alertRule } from "../db/schema/alerts";
import { user } from "../db/schema/auth";
import { seoAudit, seoIssue } from "../db/schema/seo";
import { leerContadoresBarra } from "./contadores-barra";
import type { WorkspaceData } from "../db/workspace-data";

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

describe("contadores de la barra", () => {
  it("cuenta lo del espacio, con la gravedad máxima, sin mezclar webs de otro espacio", async () => {
    const a = await espacioConDatos();
    const b = await espacioConDatos();
    const deA = await leerContadoresBarra(a.data, a.siteId, { seo: true, analiticas: true });
    expect(deA.contadores["seo-problemas"]).toEqual({ total: 1, nivel: "alta" });
    expect(deA.contadores.alertas).toEqual({ total: 1, nivel: "alta" });
    expect(deA.rastreo).toBeNull();
    // Pedir la web de B con el acceso de A no devuelve nada: todo filtra por espacio.
    const cruzado = await leerContadoresBarra(a.data, b.siteId, { seo: true, analiticas: true });
    expect(cruzado.contadores).toEqual({});
  });

  it("un módulo apagado no se lee", async () => {
    const a = await espacioConDatos();
    const apagado = await leerContadoresBarra(a.data, a.siteId, { seo: false, analiticas: false });
    expect(apagado).toEqual({ contadores: {}, rastreo: null });
  });

  it("informa del rastreo en curso con sus páginas", async () => {
    const a = await espacioConDatos();
    await ownerDb().insert(seoAudit).values({ workspaceId: a.data.workspaceId, siteId: a.siteId, status: "procesando", maxPages: 50, pagesCrawled: 20 });
    const { rastreo } = await leerContadoresBarra(a.data, a.siteId, { seo: true, analiticas: false });
    expect(rastreo).toMatchObject({ estado: "procesando", paginas: 20, maximo: 50 });
  });
});
