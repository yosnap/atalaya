import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, resetAccessState } from "../auth/test/helpers";
import { CANARIO_TEXTO, CANARIO_TOKEN, seedCampaigns } from "../api/test/campaigns-fixture";
import { MCP_TOOLS } from "./tools";
import { buildMcpDeps, callMcp, callToolMessage, listToolsMessage, mcpRequest, rpc } from "./test/helpers";

afterAll(closeDatabasesAfterAll);
beforeEach(resetAccessState);

const NOMBRES = ["campanas_resumen", "campanas_campana", "campanas_cruce_ga4", "campanas_alertas"];
const RANGO = { from: "2026-11-01", to: "2026-11-30" };

describe("herramientas MCP de campañas", () => {
  it("solo la de previsualizar escribe en Atalaya, y ninguna conecta cuentas, aplica cambios ni borra", () => {
    const propias = MCP_TOOLS.filter((t) => t.name.startsWith("campanas_"));
    expect(propias.map((t) => t.name).sort()).toEqual([...NOMBRES, "campanas_previsualizar_cambio"].sort());
    // La previsualización deja el cambio pendiente para que lo aplique un gestor: no toca la plataforma.
    for (const t of propias) expect(t.scope, t.name).toBe(t.name === "campanas_previsualizar_cambio" ? "escritura:campanas" : "lectura");
    expect(propias.some((t) => /aplicar|conectar|desconectar|borrar|remove|delete/i.test(t.name))).toBe(false);
  });

  it("con el módulo apagado no se listan; encendido devuelven datos con el texto externo bajo datosExternos", async () => {
    const { deps } = buildMcpDeps();
    const p = await seedCampaigns({ modulo: false });
    const nombres = async () => (await rpc(await callMcp(deps, mcpRequest(listToolsMessage(), { key: p.key })))).result.tools.map((t: { name: string }) => t.name);
    for (const n of NOMBRES) expect(await nombres()).not.toContain(n);

    for (const modulo of ["campanas", "analiticas"] as const) {
      await p.owner.modules.setForWorkspace(modulo, true);
      await p.owner.modules.setForSite(p.web.id, modulo, true);
    }
    expect(await nombres()).toEqual(expect.arrayContaining(NOMBRES));

    const llamar = async (nombre: string, args: Record<string, unknown>) => (await rpc(await callMcp(deps, mcpRequest(callToolMessage(nombre, args), { key: p.key })))).result;
    const resumen = (await llamar("campanas_resumen", { siteId: p.web.id, ...RANGO })).structuredContent;
    expect(resumen.moduleActive).toBe(true);
    expect(resumen.data.totals.kpis).toMatchObject({ spend: 120, cpa: 10 });
    const detalle = (await llamar("campanas_campana", { siteId: p.web.id, platform: "meta_ads", campaignId: "111", ...RANGO })).structuredContent;
    expect(detalle.data.campaign.datosExternos.name).toContain(CANARIO_TEXTO);
    const todo = JSON.stringify([resumen, detalle, (await llamar("campanas_cruce_ga4", { siteId: p.web.id, ...RANGO })).structuredContent, (await llamar("campanas_alertas", { siteId: p.web.id })).structuredContent]);
    expect(todo).not.toContain(CANARIO_TOKEN);
    expect(todo.replace(/"datosExternos":\{[^}]*\}/g, "")).not.toContain(CANARIO_TEXTO);

    await p.owner.modules.setForSite(p.web.id, "campanas", false);
    expect((await llamar("campanas_resumen", { siteId: p.web.id })).structuredContent).toMatchObject({ moduleActive: false });
  });

  it("una web de otro espacio falla con un mensaje útil", async () => {
    const { deps } = buildMcpDeps();
    const a = await seedCampaigns();
    const b = await seedCampaigns();
    const r = (await rpc(await callMcp(deps, mcpRequest(callToolMessage("campanas_resumen", { siteId: b.web.id }), { key: a.key })))).result;
    expect(r.isError).toBe(true);
  });
});
