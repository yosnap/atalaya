import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { forWorkspace } from "../db";
import { reportRecipientState, reportSession } from "../db/schema/reports";
import { closeDatabasesAfterAll, ownerDb, testKeyring, webDb } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { issueLink, revokeLink } from "./links";
import { clearSessionCookie, closeReportSession, openReportSession, readSessionCookie, REPORT_SESSION_COOKIE, sessionCookie, validateReportSession } from "./session";
import { hashToken } from "./secrets";
import { createReport } from "./service";

closeDatabasesAfterAll();

const DIA = 86_400_000;
const H1 = "aa".repeat(32);
const H2 = "bb".repeat(32);

async function montar() {
  const s = await seedSpaceWithSite();
  const getData = (w: string) => forWorkspace(webDb(), w, testKeyring);
  const informe = await createReport({ getData }, { workspaceId: s.workspaceId, siteId: s.site.id, datos: { name: "Mensual", sections: ["analiticas"] } });
  const enlace = await issueLink(webDb(), { workspaceId: s.workspaceId, reportId: informe.id });
  await ownerDb().insert(reportRecipientState).values({ reportId: informe.id, workspaceId: s.workspaceId, recipientHash: H1, checkedAt: new Date() });
  const sesion = await openReportSession(webDb(), { workspaceId: s.workspaceId, linkId: enlace.id, recipientHash: H1 });
  return { ...s, informe, enlace, sesion };
}

describe("sesión del informe", () => {
  it("guarda solo el hash, dura 7 días y valida mientras todo coincida", async () => {
    const s = await montar();
    const [fila] = await ownerDb().select().from(reportSession).where(eq(reportSession.linkId, s.enlace.id));
    expect(fila!.tokenHash).toBe(hashToken(s.sesion.token));
    expect(JSON.stringify(fila)).not.toContain(s.sesion.token);
    expect(Math.round((s.sesion.expiresAt.getTime() - Date.now()) / DIA)).toBe(7);
    expect(await validateReportSession(webDb(), s.sesion.token)).toMatchObject({ linkId: s.enlace.id, reportId: s.informe.id, workspaceId: s.workspaceId });
  });

  it("rechaza valor vacío, desconocido, caducado, cerrado, de enlace revocado o con contacto cambiado", async () => {
    const s = await montar();
    expect(await validateReportSession(webDb(), undefined)).toBeUndefined();
    expect(await validateReportSession(webDb(), "inventada")).toBeUndefined();
    expect(await validateReportSession(webDb(), s.sesion.token, new Date(Date.now() + 8 * DIA))).toBeUndefined();

    await ownerDb().update(reportRecipientState).set({ recipientHash: H2 }).where(eq(reportRecipientState.reportId, s.informe.id));
    expect(await validateReportSession(webDb(), s.sesion.token)).toBeUndefined();
    await ownerDb().update(reportRecipientState).set({ recipientHash: H1 }).where(eq(reportRecipientState.reportId, s.informe.id));
    expect(await validateReportSession(webDb(), s.sesion.token)).toBeDefined();

    await closeReportSession(webDb(), s.sesion.token);
    expect(await validateReportSession(webDb(), s.sesion.token)).toBeUndefined();

    const t = await montar();
    await revokeLink(webDb(), { workspaceId: t.workspaceId, reportId: t.informe.id });
    expect(await validateReportSession(webDb(), t.sesion.token)).toBeUndefined();
  });

  it("la sesión de otro enlace no abre este informe", async () => {
    const a = await montar();
    const b = await montar();
    const info = await validateReportSession(webDb(), b.sesion.token);
    expect(info!.reportId).toBe(b.informe.id);
    expect(info!.reportId).not.toBe(a.informe.id);
  });

  it("la cookie lleva los atributos de seguridad y solo se lee la del informe", () => {
    const c = sessionCookie("abc", new Date(Date.now() + 7 * DIA));
    expect(c).toContain(`${REPORT_SESSION_COOKIE}=abc`);
    for (const parte of ["Path=/informe", "HttpOnly", "Secure", "SameSite=Lax"]) expect(c).toContain(parte);
    expect(clearSessionCookie()).toContain("Max-Age=0");
    expect(readSessionCookie("better-auth.session_token=zzz; otra=1")).toBeUndefined();
    expect(readSessionCookie(`better-auth.session_token=zzz; ${REPORT_SESSION_COOKIE}=valor`)).toBe("valor");
  });

  it("la cookie del informe no sirve como sesión del panel", () => {
    const cabecera = `${REPORT_SESSION_COOKIE}=valor`;
    expect(cabecera).not.toContain("better-auth");
    expect(sessionCookie("v", new Date(Date.now() + DIA))).toContain("Path=/informe");
  });
});
