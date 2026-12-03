import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { forWorkspace } from "../db";
import { ReportNotFoundError } from "../db/errors";
import { reportAccessCode, reportLink, reportSession } from "../db/schema/reports";
import { closeDatabasesAfterAll, ownerDb, testKeyring, webDb, workerDb } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { activeLinkInfo, ensureLink, issueLink, purgeReportAccess, resolveLink, revokeLink } from "./links";
import { deriveLinkToken, hashToken } from "./secrets";
import { createReport } from "./service";

closeDatabasesAfterAll();

const DIA = 86_400_000;

async function montar() {
  const s = await seedSpaceWithSite();
  const informe = await createReport({ getData: (w) => forWorkspace(webDb(), w, testKeyring) }, { workspaceId: s.workspaceId, siteId: s.site.id, datos: { name: "Mensual", sections: ["analiticas"] } });
  return { ...s, informe };
}

async function sesionDe(workspaceId: string, linkId: string, extra: Partial<typeof reportSession.$inferInsert> = {}) {
  const [fila] = await ownerDb()
    .insert(reportSession)
    .values({ workspaceId, linkId, tokenHash: hashToken(`sesion-${Math.random()}-${linkId}`), recipientHash: "h", expiresAt: new Date(Date.now() + DIA), ...extra })
    .returning();
  return fila!;
}

describe("enlaces de informe", () => {
  it("emite con 90 días, guarda solo el hash y se resuelve hasta el segundo exacto de caducidad", async () => {
    const s = await montar();
    const ahora = new Date("2026-12-02T10:00:00Z");
    const enlace = await issueLink(webDb(), { workspaceId: s.workspaceId, reportId: s.informe.id, now: ahora });
    expect(enlace.expiresAt.toISOString()).toBe("2027-03-02T10:00:00.000Z");
    const [fila] = await ownerDb().select().from(reportLink).where(eq(reportLink.id, enlace.id));
    expect(fila!.tokenHash).toBe(hashToken(enlace.token));
    expect(JSON.stringify(fila)).not.toContain(enlace.token);
    expect(await resolveLink(webDb(), enlace.token, new Date(enlace.expiresAt.getTime() - 1))).toMatchObject({ linkId: enlace.id, workspaceId: s.workspaceId, reportId: s.informe.id });
    expect(await resolveLink(webDb(), enlace.token, enlace.expiresAt)).toBeUndefined();
    expect(await resolveLink(webDb(), "token-que-no-existe-en-absoluto-0000")).toBeUndefined();
    expect(await resolveLink(webDb(), "")).toBeUndefined();
  });

  it("regenerar deja un solo activo: el anterior y sus sesiones dejan de valer", async () => {
    const s = await montar();
    const a = await issueLink(webDb(), { workspaceId: s.workspaceId, reportId: s.informe.id });
    const sesion = await sesionDe(s.workspaceId, a.id);
    const b = await issueLink(webDb(), { workspaceId: s.workspaceId, reportId: s.informe.id });
    expect(await resolveLink(webDb(), a.token)).toBeUndefined();
    expect(await resolveLink(webDb(), b.token)).toBeDefined();
    const [anterior] = await ownerDb().select().from(reportLink).where(eq(reportLink.id, a.id));
    expect(anterior).toMatchObject({ revokedReason: "regenerado" });
    const [revocada] = await ownerDb().select().from(reportSession).where(eq(reportSession.id, sesion.id));
    expect(revocada!.revokedAt).not.toBeNull();
  });

  it("con llavero el token se deriva del id, se guarda solo su hash y ensureLink lo reutiliza", async () => {
    const s = await montar();
    const a = await issueLink(ownerDb(), { workspaceId: s.workspaceId, reportId: s.informe.id, keyring: testKeyring });
    expect(a.token).toBe(deriveLinkToken(testKeyring, a.id));
    const [fila] = await ownerDb().select().from(reportLink).where(eq(reportLink.id, a.id));
    expect(fila!.tokenHash).toBe(hashToken(a.token));
    expect(JSON.stringify(fila)).not.toContain(a.token);
    const b = await ensureLink(ownerDb(), { workspaceId: s.workspaceId, reportId: s.informe.id, keyring: testKeyring });
    expect(b).toMatchObject({ id: a.id, token: a.token, reused: true });
    expect(await resolveLink(webDb(), a.token)).toBeDefined();
  });

  it("ensureLink regenera con 14 días o menos, con enlace caducado y si no hay ninguno", async () => {
    const s = await montar();
    const primero = await ensureLink(ownerDb(), { workspaceId: s.workspaceId, reportId: s.informe.id, keyring: testKeyring });
    expect(primero.reused).toBe(false);
    const justo = await ensureLink(ownerDb(), { workspaceId: s.workspaceId, reportId: s.informe.id, keyring: testKeyring, now: new Date(primero.expiresAt.getTime() - 14 * DIA) });
    expect(justo.reused).toBe(false);
    expect(await resolveLink(webDb(), primero.token)).toBeUndefined();
    const caducado = await ensureLink(ownerDb(), { workspaceId: s.workspaceId, reportId: s.informe.id, keyring: testKeyring, now: new Date(justo.expiresAt.getTime() + DIA) });
    expect(caducado.reused).toBe(false);
    expect(caducado.id).not.toBe(justo.id);
  });

  it("dos regeneraciones concurrentes dejan un único enlace activo", async () => {
    const s = await montar();
    const emitidos = await Promise.all(Array.from({ length: 4 }, () => issueLink(webDb(), { workspaceId: s.workspaceId, reportId: s.informe.id })));
    const filas = await ownerDb().select().from(reportLink).where(eq(reportLink.reportId, s.informe.id));
    expect(filas).toHaveLength(4);
    expect(filas.filter((f) => f.revokedAt === null)).toHaveLength(1);
    const validos = (await Promise.all(emitidos.map((e) => resolveLink(webDb(), e.token)))).filter(Boolean);
    expect(validos).toHaveLength(1);
  });

  it("revocar invalida enlace y sesiones, es idempotente y no cruza espacios", async () => {
    const a = await montar();
    const b = await montar();
    const enlace = await issueLink(webDb(), { workspaceId: a.workspaceId, reportId: a.informe.id });
    const sesion = await sesionDe(a.workspaceId, enlace.id);
    await expect(revokeLink(webDb(), { workspaceId: b.workspaceId, reportId: a.informe.id })).rejects.toBeInstanceOf(ReportNotFoundError);
    await expect(issueLink(webDb(), { workspaceId: b.workspaceId, reportId: a.informe.id })).rejects.toBeInstanceOf(ReportNotFoundError);
    expect(await resolveLink(webDb(), enlace.token)).toBeDefined();
    expect(await revokeLink(webDb(), { workspaceId: a.workspaceId, reportId: a.informe.id })).toBe(true);
    expect(await revokeLink(webDb(), { workspaceId: a.workspaceId, reportId: a.informe.id })).toBe(false);
    expect(await resolveLink(webDb(), enlace.token)).toBeUndefined();
    expect(await activeLinkInfo(webDb(), a.workspaceId, a.informe.id)).toBeUndefined();
    const [revocada] = await ownerDb().select().from(reportSession).where(eq(reportSession.id, sesion.id));
    expect(revocada!.revokedAt).not.toBeNull();
    const [fila] = await ownerDb().select().from(reportLink).where(eq(reportLink.id, enlace.id));
    expect(fila!.revokedReason).toBe("revocado");
  });

  it("la purga borra sesiones y códigos caducados hace más de 7 días y conserva el resto, desde el trabajador", async () => {
    const s = await montar();
    const enlace = await issueLink(webDb(), { workspaceId: s.workspaceId, reportId: s.informe.id });
    const ahora = new Date("2026-12-20T00:00:00Z");
    const vieja = await sesionDe(s.workspaceId, enlace.id, { expiresAt: new Date(ahora.getTime() - 8 * DIA) });
    const reciente = await sesionDe(s.workspaceId, enlace.id, { expiresAt: new Date(ahora.getTime() - 2 * DIA) });
    const vigente = await sesionDe(s.workspaceId, enlace.id, { expiresAt: new Date(ahora.getTime() + DIA) });
    await ownerDb().insert(reportAccessCode).values([
      { workspaceId: s.workspaceId, linkId: enlace.id, codeHash: "a", recipientHash: "h", expiresAt: new Date(ahora.getTime() - 9 * DIA) },
      { workspaceId: s.workspaceId, linkId: enlace.id, codeHash: "b", recipientHash: "h", expiresAt: new Date(ahora.getTime() + DIA) },
    ]);
    const r = await purgeReportAccess(workerDb(), ahora);
    expect(r.sesiones).toBeGreaterThanOrEqual(1);
    const ids = (await ownerDb().select({ id: reportSession.id }).from(reportSession).where(eq(reportSession.linkId, enlace.id))).map((x) => x.id);
    expect(ids).not.toContain(vieja.id);
    expect(ids).toEqual(expect.arrayContaining([reciente.id, vigente.id]));
    const codigos = await ownerDb().select().from(reportAccessCode).where(eq(reportAccessCode.linkId, enlace.id));
    expect(codigos.map((c) => c.codeHash)).toEqual(["b"]);
    expect(await ownerDb().select().from(reportLink).where(eq(reportLink.id, enlace.id))).toHaveLength(1);
  });
});
