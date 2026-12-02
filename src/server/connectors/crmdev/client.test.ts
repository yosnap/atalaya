import type { Logger } from "pino";
import { describe, expect, it, vi } from "vitest";
import { CRMDEV_LIST_LIMIT } from "../../../shared/crmdev-schema";
import { ConnectorInactiveError, createGuardedRequester } from "../connector";
import { withReadAllowlist } from "../read-endpoints";
import { createCrmdevClient, CrmdevError, crmdevReadEndpoints, resolveMessageUrl } from "./client";
import { CRMDEV_READ_TOOLS, CrmdevToolNotAllowedError } from "./read-tools";
import { createCrmdevSseDouble, type CrmdevDoubleOptions } from "./sse-double";

const URL_FLUJO = "https://crm.ejemplo.com/api/mcp/sse";
const CLAVE = "clave-canario-crmdev-0001";

const logger = () => {
  const fns = { warn: vi.fn(), info: vi.fn(), error: vi.fn() };
  return fns as typeof fns & Logger;
};

function montar(opciones: CrmdevDoubleOptions = {}, extra: { activo?: boolean; timeoutMs?: number; maxStreamBytes?: number } = {}) {
  const doble = createCrmdevSseDouble({ key: CLAVE, ...opciones });
  const requester = createGuardedRequester({
    isActive: () => extra.activo ?? true,
    label: "crmdev",
    transport: withReadAllowlist(doble.transport, crmdevReadEndpoints("crm.ejemplo.com")),
    getAuthorization: () => `Bearer ${CLAVE}`,
  });
  const log = logger();
  const cliente = createCrmdevClient({ url: URL_FLUJO, request: (p) => requester({ workspaceId: "w1" }, p), logger: log, timeoutMs: extra.timeoutMs, maxStreamBytes: extra.maxStreamBytes });
  return { doble, cliente, log };
}

describe("cliente MCP de CRMDev por SSE", () => {
  it("la lista cerrada solo contiene las herramientas de lectura", () => {
    expect([...CRMDEV_READ_TOOLS]).toEqual(["list_clients", "list_projects", "get_client_contact"]);
  });

  it("hace la secuencia initialize, initialized y tools/call, con limit 200 y solo id, nombre y logo del cliente", async () => {
    const { doble, cliente } = montar({ clients: [{ id: "c1", name: "Cliente Uno", email: "a@b.c", phone: "600", address: "Calle 1" }] });
    const r = await cliente.listClients();
    expect(r).toEqual({ items: [{ id: "c1", name: "Cliente Uno", logo: null }], posiblesMas: false });
    expect(doble.rpc.map((x) => x.method)).toEqual(["initialize", "notifications/initialized", "tools/call"]);
    expect(doble.rpc[0]!.params).toMatchObject({ protocolVersion: "2024-11-05" });
    expect(doble.rpc[2]!.params).toEqual({ name: "list_clients", arguments: { limit: CRMDEV_LIST_LIMIT } });
    expect(doble.cierres()).toBe(1);
  });

  it("de los proyectos conserva id, nombre, estado, cliente y logo (descarta el resto)", async () => {
    const { cliente } = montar({ projects: [{ id: 7, name: "Web", status: "active", clientId: "c1", logo: "https://logos.ejemplo.com/web.png", progress: 40, client: { id: "c1", email: "x@y.z" } }] });
    expect((await cliente.listProjects()).items).toEqual([{ id: "7", name: "Web", status: "active", clientId: "c1", logo: "https://logos.ejemplo.com/web.png" }]);
  });

  it("el logo solo se conserva si es una URL https; lo demás queda a null", async () => {
    const { cliente } = montar({
      clients: [
        { id: "c1", name: "Con logo", logo: "https://logos.ejemplo.com/a.png" },
        { id: "c2", name: "Con http", logo: "http://logos.ejemplo.com/b.png" },
        { id: "c3", name: "Con basura", logo: "javascript:alert(1)" },
        { id: "c4", name: "Sin logo", logo: null },
      ],
    });
    const logos = Object.fromEntries((await cliente.listClients()).items.map((c) => [c.name, c.logo]));
    expect(logos).toEqual({
      "Con logo": "https://logos.ejemplo.com/a.png",
      "Con http": null,
      "Con basura": null,
      "Sin logo": null,
    });
  });

  it("avisa de que puede haber más al llegar al tope pedido", async () => {
    const clients = Array.from({ length: CRMDEV_LIST_LIMIT }, (_, i) => ({ id: `c${i}`, name: `C ${i}` }));
    expect((await montar({ clients }).cliente.listClients()).posiblesMas).toBe(true);
  });

  it("una herramienta fuera de la lista no se llama: no sale nada y se registra", async () => {
    const { doble, cliente, log } = montar();
    await expect(cliente.callTool("delete_client", { id: "c1" })).rejects.toBeInstanceOf(CrmdevToolNotAllowedError);
    await expect(cliente.callTool("create_project", {})).rejects.toBeInstanceOf(CrmdevToolNotAllowedError);
    expect(doble.calls).toHaveLength(0);
    expect(log.warn).toHaveBeenCalledWith(expect.objectContaining({ evento: "crmdev.herramienta.rechazada", herramienta: "delete_client" }), expect.any(String));
  });

  it("con el cerrojo cerrado hay cero salidas", async () => {
    const { doble, cliente } = montar({}, { activo: false });
    await expect(cliente.listClients()).rejects.toBeInstanceOf(ConnectorInactiveError);
    expect(doble.calls).toHaveLength(0);
  });

  it("ignora el origen anunciado y envía los POST siempre al origen configurado", async () => {
    const { doble, cliente } = montar({ announceOrigin: "https://otro.malicioso.example", clients: [] });
    await cliente.listClients();
    const posts = doble.calls.filter((c) => c.method === "POST").map((c) => c.url);
    expect(posts.length).toBe(3);
    for (const u of posts) expect(u).toBe("https://crm.ejemplo.com/api/mcp/message?sessionId=s1");
    expect(doble.urls().some((u) => u.includes("malicioso") || u.includes("localhost"))).toBe(false);
  });

  it("rechaza una ruta anunciada fuera de /api/mcp/ sin enviar nada", async () => {
    const { doble, cliente } = montar({ announcePath: "/admin/borrar?sessionId=abc" });
    await expect(cliente.listClients()).rejects.toBeInstanceOf(CrmdevError);
    expect(doble.rpc).toHaveLength(0);
    expect(resolveMessageUrl(URL_FLUJO, "http://localhost:3000/api/mcp/../admin")).toBeUndefined();
    expect(resolveMessageUrl(URL_FLUJO, "/api/mcp/message?sessionId=z")).toBe("https://crm.ejemplo.com/api/mcp/message?sessionId=z");
  });

  it("corta un flujo que supera el tope de bytes y lo cierra", async () => {
    const { doble, cliente } = montar({ flood: 5000 }, { maxStreamBytes: 2000 });
    await expect(cliente.listClients()).rejects.toMatchObject({ code: "no_disponible" });
    expect(doble.cierres()).toBe(1);
  });

  it("corta una sesión que no responde al agotar el tiempo total", async () => {
    const { doble, cliente } = montar({ silent: true }, { timeoutMs: 80 });
    await expect(cliente.listClients()).rejects.toMatchObject({ code: "no_disponible" });
    expect(doble.cierres()).toBe(1);
  });

  it("ignora una respuesta con un id desconocido", async () => {
    const extra = `event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: 99, result: { content: [{ type: "text", text: '[{"id":"falso","name":"Falso"}]' }] } })}\n\n`;
    const { cliente } = montar({ extraEvents: [extra], clients: [{ id: "c1", name: "Real" }] });
    expect((await cliente.listClients()).items).toEqual([{ id: "c1", name: "Real", logo: null }]);
  });

  it("una clave rechazada se traduce a un error accionable sin la clave", async () => {
    const doble = createCrmdevSseDouble({ key: "otra-clave-distinta" });
    const requester = createGuardedRequester({ isActive: () => true, transport: withReadAllowlist(doble.transport, crmdevReadEndpoints("crm.ejemplo.com")), getAuthorization: () => `Bearer ${CLAVE}` });
    const cliente = createCrmdevClient({ url: URL_FLUJO, request: (p) => requester({ workspaceId: "w1" }, p), logger: logger() });
    const error = await cliente.listClients().catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "clave_invalida" });
    expect(String((error as Error).message)).not.toContain(CLAVE);
  });

  it("una respuesta con otra forma se rechaza como no válida", async () => {
    const { cliente } = montar({ clients: [{ nombre: "sin id" }] });
    await expect(cliente.listClients()).rejects.toMatchObject({ code: "respuesta_no_valida" });
  });

  it("un estado distinto de 202 en el POST falla y cierra el flujo", async () => {
    const { doble, cliente } = montar({ postStatus: 500 });
    await expect(cliente.listClients()).rejects.toMatchObject({ code: "no_disponible" });
    expect(doble.cierres()).toBe(1);
  });

  it("la lista cerrada del transporte rechaza otras rutas y hosts de CRMDev", async () => {
    const doble = createCrmdevSseDouble();
    const t = withReadAllowlist(doble.transport, crmdevReadEndpoints("crm.ejemplo.com"));
    await expect(t({ url: "https://crm.ejemplo.com/api/clients", method: "GET" })).rejects.toThrow();
    await expect(t({ url: "https://otro.example/api/mcp/sse", method: "GET" })).rejects.toThrow();
    expect(doble.calls).toHaveLength(0);
  });

  it("clientes y proyectos van en una sola sesión: un initialize y dos tools/call", async () => {
    const { doble, cliente } = montar({ clients: [{ id: "c1", name: "Cliente Uno" }], projects: [{ id: 7, name: "Web", status: "active", clientId: "c1" }] });
    const { clientes, proyectos } = await cliente.listAll();
    expect(clientes.items).toEqual([{ id: "c1", name: "Cliente Uno", logo: null }]);
    expect(proyectos.items).toEqual([{ id: "7", name: "Web", status: "active", clientId: "c1", logo: null }]);
    expect(doble.rpc.map((x) => x.method)).toEqual(["initialize", "notifications/initialized", "tools/call", "tools/call"]);
    expect(doble.cierres()).toBe(1);
  });

  it("si el flujo falla antes del primer trozo rechaza enseguida, sin esperar al plazo de la sesión", async () => {
    const { doble, cliente } = montar({ streamStatus: 503 }, { timeoutMs: 10_000 });
    const t0 = Date.now();
    await expect(cliente.listClients()).rejects.toBeInstanceOf(CrmdevError);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(doble.cierres()).toBeLessThanOrEqual(1);
  });

  it("un flujo abierto que no envía ni el anuncio vence por el plazo y se corta la conexión", async () => {
    const { doble, cliente } = montar({ mute: true }, { timeoutMs: 300 });
    const t0 = Date.now();
    await expect(cliente.listClients()).rejects.toBeInstanceOf(CrmdevError);
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(doble.cierres()).toBe(1);
  });
});
