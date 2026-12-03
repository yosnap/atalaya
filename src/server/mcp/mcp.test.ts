import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { SCOPES } from "../../shared/scopes";
import { forWorkspace } from "../db";
import { revokeApiKey } from "../auth/api-keys";
import { closeDatabasesAfterAll, resetAccessState, seedMember } from "../auth/test/helpers";
import { ownerDb, uniqueDomain } from "../db/test/helpers";
import { json } from "../api/test/helpers";
import { MCP_TOOLS, toolAccessMatrix } from "./tools";
import {
  buildMcpDeps,
  callMcp,
  callToolMessage,
  initializeMessage,
  listToolsMessage,
  mcpRequest,
  rpc,
  seedSpace,
  uniqueIp,
} from "./test/helpers";

afterAll(closeDatabasesAfterAll);
beforeEach(resetAccessState);

const nombres = (respuesta: { result: { tools: { name: string }[] } }) => respuesta.result.tools.map((t) => t.name).sort();

async function seedSite(workspaceId: string) {
  return forWorkspace(ownerDb(), workspaceId).sites.create({ name: "Web", domain: uniqueDomain() });
}

describe("autenticación y transporte del MCP", () => {
  it("sin clave, con clave inválida o revocada se rechaza con 401", async () => {
    const { deps, lines } = buildMcpDeps();
    expect((await callMcp(deps, mcpRequest(initializeMessage()))).status).toBe(401);
    const inválida = await callMcp(deps, mcpRequest(initializeMessage(), { key: "atl_clave-que-no-existe" }));
    expect(inválida.status).toBe(401);
    expect((await json(inválida)).error.code).toBe("clave_invalida");

    const s = await seedSpace();
    await revokeApiKey(s.data, s.userId, s.keyId);
    expect((await callMcp(deps, mcpRequest(initializeMessage(), { key: s.key }))).status).toBe(401);
    expect(lines().some((l) => l.includes("claves.rechazo"))).toBe(true);
    expect(lines().some((l) => l.includes(s.key))).toBe(false);
  });

  it("una clave en la URL se ignora", async () => {
    const { deps } = buildMcpDeps();
    const s = await seedSpace();
    for (const parametro of ["key", "api_key", "token", "authorization"]) {
      const r = await callMcp(deps, mcpRequest(initializeMessage(), { path: `/api/mcp?${parametro}=${s.key}` }));
      expect(r.status).toBe(401);
    }
  });

  it("una sesión completa funciona: inicialización, tools/list y llamada a la herramienta de prueba", async () => {
    const { deps } = buildMcpDeps();
    const s = await seedSpace();
    const inicio = await callMcp(deps, mcpRequest(initializeMessage(), { key: s.key }));
    expect(inicio.status).toBe(200);
    expect((await rpc(inicio)).result.serverInfo.name).toBe("atalaya");

    const lista = await callMcp(deps, mcpRequest(listToolsMessage(), { key: s.key }));
    expect(nombres(await rpc(lista))).toEqual(["atalaya_ping", "informes_envios", "informes_listar"]);

    const llamada = await callMcp(deps, mcpRequest(callToolMessage("atalaya_ping"), { key: s.key }));
    const cuerpo = await rpc(llamada);
    expect(cuerpo.result.isError).toBeUndefined();
    expect(cuerpo.result.structuredContent.servicio).toBe("atalaya");
    expect(cuerpo.result.structuredContent.alcances).toEqual(expect.arrayContaining(["lectura"]));
    expect(llamada.headers.get("x-request-id")).toBeTruthy();
    expect(JSON.stringify(cuerpo)).not.toContain(s.key);
  });

  it("solo admite POST con JSON, rechaza JSON roto y cuerpos grandes", async () => {
    const { deps } = buildMcpDeps();
    const s = await seedSpace();
    const get = await callMcp(deps, mcpRequest(undefined, { key: s.key, method: "GET" }));
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");
    const texto = await callMcp(deps, mcpRequest(initializeMessage(), { key: s.key, headers: { "content-type": "text/plain" } }));
    expect(texto.status).toBe(415);
    const roto = new Request("https://atalaya.test/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${s.key}` },
      body: "{no es json",
    });
    expect((await callMcp(deps, roto)).status).toBe(400);
    const grande = mcpRequest({ ...initializeMessage(), relleno: "x".repeat(4096) }, { key: s.key });
    expect((await callMcp(deps, grande)).status).toBe(413);
  });

  it("Origin no permitido y CORS se rechazan sin cabeceras Access-Control", async () => {
    const { deps, lines } = buildMcpDeps();
    const s = await seedSpace();
    const origen = await callMcp(deps, mcpRequest(initializeMessage(), { key: s.key, headers: { origin: "https://otro.example" } }));
    expect(origen.status).toBe(403);
    expect((await json(origen)).error.code).toBe("origen_no_permitido");
    const previa = await callMcp(deps, mcpRequest(undefined, { method: "OPTIONS", key: s.key }));
    expect(previa.status).toBe(403);
    expect([...previa.headers.keys()].some((h) => h.startsWith("access-control-"))).toBe(false);
    expect(lines().filter((l) => l.includes("http.rechazo")).length).toBeGreaterThanOrEqual(2);
  });

  it("HTTP fuera de loopback da 400 y no se acepta la clave", async () => {
    const { deps } = buildMcpDeps();
    const s = await seedSpace();
    const r = await callMcp(deps, mcpRequest(initializeMessage(), { key: s.key, secure: false }), "198.18.0.9");
    expect(r.status).toBe(400);
    expect((await json(r)).error.code).toBe("https_requerido");
  });
});

describe("herramientas: registro, módulos y alcances", () => {
  it("tools/list sale del registro y se filtra por módulo", async () => {
    const { deps } = buildMcpDeps();
    const s = await seedSpace();
    const sinModulo = await rpc(await callMcp(deps, mcpRequest(listToolsMessage(), { key: s.key })));
    expect(nombres(sinModulo)).toEqual(MCP_TOOLS.filter((t) => !t.module).map((t) => t.name).sort());

    await s.data.modules.setForWorkspace("seo", true);
    await s.data.modules.setForWorkspace("analiticas", true);
    await s.data.modules.setForWorkspace("campanas", true);
    const conModulo = await rpc(await callMcp(deps, mcpRequest(listToolsMessage(), { key: s.key })));
    expect(nombres(conModulo)).toEqual(MCP_TOOLS.map((t) => t.name).sort());
    for (const herramienta of conModulo.result.tools) expect(herramienta.inputSchema.type).toBe("object");

    await s.data.modules.setForWorkspace("seo", false);
    await s.data.modules.setForWorkspace("analiticas", false);
    await s.data.modules.setForWorkspace("campanas", false);
    const apagado = await rpc(await callMcp(deps, mcpRequest(listToolsMessage(), { key: s.key })));
    expect(nombres(apagado)).toEqual(nombres(sinModulo));
  });

  it("una herramienta inexistente se rechaza", async () => {
    const { deps } = buildMcpDeps();
    const s = await seedSpace();
    const cuerpo = await rpc(await callMcp(deps, mcpRequest(callToolMessage("no_existe"), { key: s.key })));
    expect(cuerpo.error?.message ?? cuerpo.result?.content?.[0]?.text).toMatch(/no_existe|not found|desconoc/i);
    expect(cuerpo.result?.isError ?? true).toBe(true);
  });

  it("una herramienta de un módulo apagado se rechaza sin ninguna petición saliente", async () => {
    const { deps, salidas } = buildMcpDeps();
    const s = await seedSpace();
    const web = await seedSite(s.workspaceId);
    const cuerpo = await rpc(await callMcp(deps, mcpRequest(callToolMessage("seo_comprobar_web", { siteId: web.id }), { key: s.key })));
    expect(cuerpo.error?.message ?? cuerpo.result?.content?.[0]?.text).toMatch(/seo_comprobar_web|not found|desconoc/i);
    expect(salidas).toHaveLength(0);

    // Encendido en el espacio pero apagado en la web: tampoco sale.
    await s.data.modules.setForWorkspace("seo", true);
    const enWeb = await rpc(await callMcp(deps, mcpRequest(callToolMessage("seo_comprobar_web", { siteId: web.id }), { key: s.key })));
    expect(enWeb.result.isError).toBe(true);
    expect(salidas).toHaveLength(0);
  });

  it("con el módulo encendido en espacio y web el conector sí hace su petición, y el texto externo va como dato", async () => {
    const { deps, salidas } = buildMcpDeps();
    const s = await seedSpace();
    const web = await seedSite(s.workspaceId);
    await s.data.modules.setForWorkspace("seo", true);
    await s.data.modules.setForSite(web.id, "seo", true);
    const cuerpo = await rpc(await callMcp(deps, mcpRequest(callToolMessage("seo_comprobar_web", { siteId: web.id }), { key: s.key })));
    expect(cuerpo.result.isError).toBeUndefined();
    expect(salidas).toEqual([{ url: `https://${web.domain}/`, method: "GET", maxBytes: 2 * 1024 * 1024 }]);
    expect(cuerpo.result.structuredContent).toEqual({
      dominio: web.domain,
      estado: 200,
      datosExternos: { titulo: "Portada de prueba" },
    });
  });

  it("valida las entradas con Zod", async () => {
    const { deps, salidas } = buildMcpDeps();
    const s = await seedSpace();
    await s.data.modules.setForWorkspace("seo", true);
    const cuerpo = await rpc(await callMcp(deps, mcpRequest(callToolMessage("seo_comprobar_web", { siteId: "no-es-uuid" }), { key: s.key })));
    expect(cuerpo.result?.isError ?? Boolean(cuerpo.error)).toBe(true);
    expect(salidas).toHaveLength(0);
  });

  it.each(toolAccessMatrix().map((c) => [c.id, c] as const))("%s exige su alcance (403)", async (_id, celda) => {
    const { deps, lines } = buildMcpDeps();
    // Una clave con todos los alcances salvo el exigido.
    const s = await seedSpace(SCOPES.filter((alcance) => alcance !== celda.scope));
    await s.data.modules.setForWorkspace("seo", true);
    await s.data.modules.setForWorkspace("analiticas", true);
    await s.data.modules.setForWorkspace("campanas", true);
    const r = await callMcp(deps, mcpRequest(callToolMessage(celda.id, {}), { key: s.key }));
    expect(r.status).toBe(403);
    expect(lines().some((l) => l.includes(celda.id))).toBe(true);
  });

  it("cada herramienta del registro está aislada por espacio: una web de otro espacio no se ve", async () => {
    const { deps, salidas } = buildMcpDeps();
    // Todas las escrituras: la prueba recorre el registro entero y necesita ver cada herramienta.
    const a = await seedSpace(["lectura", "escritura:nucleo", "escritura:seo", "escritura:analiticas", "escritura:campanas"]);
    const b = await seedSpace();
    const ajena = await seedSite(b.workspaceId);
    for (const modulo of ["seo", "analiticas", "campanas"] as const) {
      await a.data.modules.setForWorkspace(modulo, true);
      await b.data.modules.setForWorkspace(modulo, true);
      await b.data.modules.setForSite(ajena.id, modulo, true);
    }
    for (const herramienta of MCP_TOOLS.filter((t) => "siteId" in t.input.shape)) {
      const extra = herramienta.name === "campanas_campana" ? { platform: "meta_ads", campaignId: "1" } : herramienta.name === "campanas_previsualizar_cambio" ? { plataforma: "meta_ads", campanaId: "1", accion: "pausar" } : {};
      const cuerpo = await rpc(await callMcp(deps, mcpRequest(callToolMessage(herramienta.name, { siteId: ajena.id, ...extra }), { key: a.key })));
      expect(cuerpo.result.isError).toBe(true);
      expect(cuerpo.result.content[0].text).toMatch(/no existe/);
    }
    expect(salidas).toHaveLength(0);
  });

  it("un miembro de dos espacios no cruza datos con la clave de uno", async () => {
    const { deps } = buildMcpDeps();
    const a = await seedSpace();
    await seedMember("member", a.workspaceId);
    const cuerpo = await rpc(await callMcp(deps, mcpRequest(callToolMessage("atalaya_ping"), { key: a.key })));
    expect(cuerpo.result.structuredContent.servicio).toBe("atalaya");
  });
});

describe("límites de peticiones del MCP con reloj simulado", () => {
  it("120 por minuto por clave: la 121 da 429 con Retry-After y la ventana siguiente reabre", async () => {
    const { deps, clock, lines } = buildMcpDeps();
    const s = await seedSpace();
    const ip = uniqueIp();
    for (let i = 0; i < 120; i += 1) {
      expect((await callMcp(deps, mcpRequest(listToolsMessage(), { key: s.key }), ip)).status).toBe(200);
    }
    const exceso = await callMcp(deps, mcpRequest(listToolsMessage(), { key: s.key }), ip);
    expect(exceso.status).toBe(429);
    expect(Number(exceso.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(lines().some((l) => l.includes("429") || l.includes("limite"))).toBe(true);
    clock.advance(61);
    expect((await callMcp(deps, mcpRequest(listToolsMessage(), { key: s.key }), ip)).status).toBe(200);
  });

  it("30 por minuto por IP sin clave válida", async () => {
    const { deps, clock } = buildMcpDeps();
    const ip = uniqueIp();
    for (let i = 0; i < 30; i += 1) {
      expect((await callMcp(deps, mcpRequest(initializeMessage(), { key: "atl_no-valida" }), ip)).status).toBe(401);
    }
    const exceso = await callMcp(deps, mcpRequest(initializeMessage(), { key: "atl_no-valida" }), ip);
    expect(exceso.status).toBe(429);
    expect(exceso.headers.get("retry-after")).toBeTruthy();
    clock.advance(61);
    expect((await callMcp(deps, mcpRequest(initializeMessage(), { key: "atl_no-valida" }), ip)).status).toBe(401);
  });
});
