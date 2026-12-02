import { describe, expect, it } from "vitest";
import { forWorkspace } from "../../db";
import { closeDatabasesAfterAll, workerDb } from "../../db/test/helpers";
import { auditarGtmJob, processJob } from "../../worker/jobs";
import { buildJobContext, seedSpaceWithSite } from "../../worker/test/helpers";

closeDatabasesAfterAll();

async function montar(opciones: { auditor?: boolean; conexion?: boolean } = {}) {
  const s = await seedSpaceWithSite();
  await s.data.modules.setForWorkspace("analiticas", true);
  await s.data.modules.setForSite(s.site.id, "analiticas", true);
  let conexionId = "";
  if (opciones.conexion !== false) {
    const cuenta = await s.data.providerAccounts.create({ provider: "google", label: "a@b.c", accountEmail: "a@b.c", scopesGranted: [], credentials: "{}" });
    const c = await s.data.connections.link({ siteId: s.site.id, source: "gtm", providerAccountId: cuenta.id, resourceId: "accounts/1/containers/2", resourceLabel: "C", resourceMeta: {}, dayBasis: null });
    await s.data.connections.setStatus(c.id, "active");
    conexionId = c.id;
  }
  const llamadas: unknown[] = [];
  const auditor = { audit: async (alcance: unknown) => (llamadas.push(alcance), { findings: [], written: 3, resolved: 0 }) };
  const base = buildJobContext();
  const contexto = { ...base.contexto, ...(opciones.auditor === false ? {} : { gtmAuditor: auditor }) };
  const registro = await forWorkspace(workerDb(), s.workspaceId).syncJobs.create({ siteId: s.site.id, source: "auditoria_gtm", kind: "diaria", rangeFrom: "2026-12-01", rangeTo: "2026-12-01" });
  return { ...s, contexto, llamadas, conexionId, registro, carga: { workspaceId: s.workspaceId, siteId: s.site.id, syncJobId: registro.id } };
}

describe("trabajo de auditoría de GTM", () => {
  it("ejecuta el auditor, completa el registro y no se repite", async () => {
    const s = await montar();
    await processJob(auditarGtmJob, s.carga, s.contexto);
    expect(s.llamadas).toEqual([{ workspaceId: s.workspaceId, siteId: s.site.id, connectionId: s.conexionId }]);
    const r = await s.data.syncJobs.get(s.registro.id);
    expect(r).toMatchObject({ status: "completado", rowsWritten: 3 });
    await processJob(auditarGtmJob, s.carga, s.contexto);
    expect(s.llamadas.length).toBe(1);
  });

  it("sin auditor o sin conexión lo anota y no falla", async () => {
    const a = await montar({ auditor: false });
    await processJob(auditarGtmJob, a.carga, a.contexto);
    expect((await a.data.syncJobs.get(a.registro.id))?.errorCode).toBe("sin_lector");
    const b = await montar({ conexion: false });
    await processJob(auditarGtmJob, b.carga, b.contexto);
    expect((await b.data.syncJobs.get(b.registro.id))?.errorCode).toBe("conexion_inexistente");
  });

  it("con el módulo apagado se descarta sin llamar al auditor", async () => {
    const s = await montar();
    await s.data.modules.setForWorkspace("analiticas", false);
    expect(await processJob(auditarGtmJob, s.carga, s.contexto)).toBe("modulo-apagado");
    expect(s.llamadas.length).toBe(0);
  });
});
