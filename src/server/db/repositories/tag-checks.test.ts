import { describe, expect, it } from "vitest";
import { forWorkspace } from "..";
import { closeDatabasesAfterAll, createWorkspace, workerDb } from "../test/helpers";

closeDatabasesAfterAll();

async function montar(modulo = true) {
  const data = await createWorkspace();
  const site = await data.sites.create({ name: "Web", domain: `tc-${Date.now().toString(36)}.ejemplo.com` });
  if (modulo) {
    await data.modules.setForWorkspace("analiticas", true);
    await data.modules.setForSite(site.id, "analiticas", true);
  }
  return { data: forWorkspace(workerDb(), data.workspaceId), web: data, site };
}

describe("comprobaciones de etiquetas y páginas clave", () => {
  it("guarda y devuelve la última comprobación de cada página", async () => {
    const { data, site } = await montar();
    const hallazgo = { codigo: "etiqueta_ausente", gravedad: "alto" as const, etiqueta: "ga4" as const };
    await data.tagChecks.record(site.id, [{ url: "https://a.com/", httpStatus: 200, durationMs: 10, findings: [hallazgo], mode: "html", checkedAt: new Date("2026-12-01T00:00:00Z") }]);
    await data.tagChecks.record(site.id, [{ url: "https://a.com/", httpStatus: 200, durationMs: 20, findings: [], mode: "html", checkedAt: new Date("2026-12-02T00:00:00Z") }]);
    const ultimas = await data.tagChecks.latest(site.id);
    expect(ultimas).toHaveLength(1);
    expect(ultimas[0]).toMatchObject({ durationMs: 20, findings: [] });
  });

  it("con el módulo apagado no escribe", async () => {
    const { data, site } = await montar(false);
    expect(await data.tagChecks.record(site.id, [{ url: "https://a.com/", httpStatus: 200, durationMs: 1, findings: [], mode: "html" }])).toBeUndefined();
    expect(await data.tagChecks.latest(site.id)).toEqual([]);
  });

  it("rechaza hallazgos con forma inválida", async () => {
    const { data, site } = await montar();
    await expect(data.tagChecks.record(site.id, [{ url: "u", httpStatus: 200, durationMs: 1, findings: [{ codigo: "X", gravedad: "alto" } as never], mode: "html" }])).rejects.toThrow();
  });

  it("las páginas clave no se duplican y no cruzan espacios", async () => {
    const { web: data, site } = await montar();
    const a = await data.siteKeyPages.add({ siteId: site.id, url: "/precios" });
    const b = await data.siteKeyPages.add({ siteId: site.id, url: "/precios" });
    expect(b.id).toBe(a.id);
    expect(await data.siteKeyPages.list(site.id)).toHaveLength(1);
    const otro = await createWorkspace();
    expect(await otro.siteKeyPages.list(site.id)).toEqual([]);
    await expect(otro.siteKeyPages.add({ siteId: site.id, url: "/x" })).rejects.toThrow();
  });
});
