import { sql } from "drizzle-orm";
import { describe, it } from "vitest";
import { report, reportAccessCode, reportDelivery, reportLink } from "./schema/reports";
import { closeDatabasesAfterAll, createWorkspace, expectPgError, ownerDb, uniqueDomain, webDb, workerDb } from "./test/helpers";

closeDatabasesAfterAll();

async function espacioConInforme() {
  const data = await createWorkspace();
  const web = await data.sites.create({ name: "Web", domain: uniqueDomain() });
  const [informe] = await ownerDb()
    .insert(report)
    .values({ workspaceId: data.workspaceId, siteId: web.id, name: "Mensual", sections: ["seo"] })
    .returning();
  return { data, web, informe: informe! };
}

const enlace = (workspaceId: string, reportId: string, hash: string) => ({
  workspaceId,
  reportId,
  tokenHash: hash,
  expiresAt: new Date(Date.now() + 86_400_000),
});

describe("esquema de informes", () => {
  it("la clave foránea compuesta impide cruzar espacios", async () => {
    const a = await espacioConInforme();
    const b = await createWorkspace();
    await expectPgError(
      ownerDb().insert(report).values({ workspaceId: b.workspaceId, siteId: a.web.id, name: "X", sections: ["seo"] }),
      "23503",
      "report_site_fk",
    );
    await expectPgError(
      ownerDb().insert(reportLink).values(enlace(b.workspaceId, a.informe.id, `h-${Math.random()}`)),
      "23503",
      "report_link_report_fk",
    );
  });

  it("rechaza secciones vacías y nombres vacíos", async () => {
    const { data, web } = await espacioConInforme();
    await expectPgError(ownerDb().insert(report).values({ workspaceId: data.workspaceId, siteId: web.id, name: "X", sections: [] }), "23514", "report_sections_ck");
    await expectPgError(ownerDb().insert(report).values({ workspaceId: data.workspaceId, siteId: web.id, name: "", sections: ["seo"] }), "23514", "report_name_ck");
  });

  it("solo puede haber un enlace activo por informe", async () => {
    const { data, informe } = await espacioConInforme();
    await ownerDb().insert(reportLink).values(enlace(data.workspaceId, informe.id, `a-${Math.random()}`));
    await expectPgError(ownerDb().insert(reportLink).values(enlace(data.workspaceId, informe.id, `b-${Math.random()}`)), "23505", "report_link_active_uq");
    await ownerDb().update(reportLink).set({ revokedAt: new Date(), revokedReason: "regenerado" }).where(sql`report_id = ${informe.id}`);
    await ownerDb().insert(reportLink).values(enlace(data.workspaceId, informe.id, `c-${Math.random()}`));
  });

  it("el token es único y la revocación exige motivo", async () => {
    const { data, informe } = await espacioConInforme();
    const hash = `u-${Math.random()}`;
    await ownerDb().insert(reportLink).values({ ...enlace(data.workspaceId, informe.id, hash), revokedAt: new Date(), revokedReason: "revocado" });
    await expectPgError(ownerDb().insert(reportLink).values({ ...enlace(data.workspaceId, informe.id, hash), revokedAt: new Date(), revokedReason: "revocado" }), "23505", "report_link_token_hash_uq");
    await expectPgError(ownerDb().insert(reportLink).values({ ...enlace(data.workspaceId, informe.id, `v-${Math.random()}`), revokedAt: new Date() }), "23514", "report_link_revoked_ck");
  });

  it("un envío es único por informe y periodo", async () => {
    const { data, informe } = await espacioConInforme();
    const fila = { workspaceId: data.workspaceId, reportId: informe.id, periodKey: "2026-11", scheduledFor: new Date() };
    await ownerDb().insert(reportDelivery).values(fila);
    await expectPgError(ownerDb().insert(reportDelivery).values(fila), "23505", "report_delivery_period_uq");
    await ownerDb().insert(reportDelivery).values({ ...fila, periodKey: "2026-12" }).onConflictDoNothing();
  });

  it("un código solo cuelga de un enlace del mismo espacio", async () => {
    const a = await espacioConInforme();
    const b = await createWorkspace();
    const [link] = await ownerDb().insert(reportLink).values(enlace(a.data.workspaceId, a.informe.id, `k-${Math.random()}`)).returning();
    await expectPgError(
      ownerDb().insert(reportAccessCode).values({ workspaceId: b.workspaceId, linkId: link!.id, codeHash: "x", recipientHash: "y", expiresAt: new Date() }),
      "23503",
      "report_access_code_link_fk",
    );
  });

  it("la web y el trabajador solo tienen los permisos previstos", async () => {
    const { informe } = await espacioConInforme();
    await expectPgError(webDb().execute(sql`delete from report where id = ${informe.id}`), "42501");
    await expectPgError(workerDb().execute(sql`delete from report_delivery`), "42501");
    await expectPgError(webDb().execute(sql`insert into report_delivery (workspace_id, report_id, period_key, scheduled_for) values ('x', ${informe.id}, 'p', now())`), "42501");
    await expectPgError(workerDb().execute(sql`insert into report_access_code (workspace_id, link_id, code_hash, recipient_hash, expires_at) values ('x', gen_random_uuid(), 'x', 'y', now())`), "42501");
    await expectPgError(workerDb().execute(sql`delete from report_link`), "42501");
    // La purga de códigos y sesiones es la única excepción con DELETE, para la web y para el trabajador.
    await workerDb().execute(sql`delete from report_access_code where expires_at < now() - interval '7 days'`);
    await workerDb().execute(sql`delete from report_session where expires_at < now() - interval '7 days'`);
    await webDb().execute(sql`delete from report_access_code where expires_at < now() - interval '7 days'`);
    await webDb().execute(sql`delete from report_session where expires_at < now() - interval '7 days'`);
  });
});
