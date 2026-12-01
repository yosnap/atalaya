import { describe, expect, it } from "vitest";
import { ModuleDisabledError, type ConnectorRequest, type ConnectorResponse } from "../../connectors/connector";
import { closeDatabasesAfterAll, testKeyring, webDb } from "../../db/test/helpers";
import { forWorkspace } from "../../db";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { CloudflareError, linkCloudflareZone, listCloudflareZones, unlinkCloudflareZone } from "./zones";

closeDatabasesAfterAll();

const TOKEN = "canario-cloudflare-0123456789";
const ZONA = "0123456789abcdef0123456789abcdef";
const AHORA = new Date("2026-12-01T10:00:00Z");
const ok = (cuerpo: object): ConnectorResponse => ({ status: 200, headers: {}, body: JSON.stringify(cuerpo) });

async function montar() {
  const s = await seedSpaceWithSite();
  await s.data.modules.setForWorkspace("analiticas", true);
  await s.data.modules.setForSite(s.site.id, "analiticas", true);
  const llamadas: ConnectorRequest[] = [];
  let responder: (url: string) => ConnectorResponse = (url) =>
    url.includes("/tokens/verify") ? ok({ success: true, result: { status: "active" } }) : ok({ success: true, result: [{ id: ZONA, name: "ejemplo.com", status: "active", account: { name: "Cuenta" } }], result_info: { total_pages: 1 } });
  const transport = async (p: ConnectorRequest) => {
    llamadas.push(p);
    return responder(p.url);
  };
  const deps = { db: webDb(), getData: (w: string) => forWorkspace(webDb(), w, testKeyring), transport, now: () => AHORA };
  const entrada = { workspaceId: s.workspaceId, siteId: s.site.id, token: TOKEN };
  return { ...s, deps, entrada, llamadas, responder: (f: typeof responder) => (responder = f) };
}

describe("zonas de Cloudflare", () => {
  it("verifica el token y lista las zonas con GET", async () => {
    const s = await montar();
    const zonas = await listCloudflareZones(s.deps, s.entrada);
    expect(zonas).toEqual([{ zoneId: ZONA, name: "ejemplo.com", status: "active", accountName: "Cuenta" }]);
    expect(s.llamadas.every((l) => !l.method || l.method === "GET")).toBe(true);
    expect(s.llamadas[0]?.headers?.authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("un token rechazado da un aviso claro sin el valor", async () => {
    const s = await montar();
    s.responder(() => ({ status: 401, headers: {}, body: JSON.stringify({ errors: [{ message: TOKEN }] }) }));
    const e = await listCloudflareZones(s.deps, s.entrada).catch((x: Error) => x);
    expect(e).toBeInstanceOf(CloudflareError);
    expect((e as CloudflareError).code).toBe("token_invalido");
    expect((e as Error).message).not.toContain(TOKEN);
  });

  it("enlaza la zona con el token cifrado, pide el relleno y desvincula descartando el token", async () => {
    const s = await montar();
    const { connection } = await linkCloudflareZone(s.deps, { ...s.entrada, zoneId: ZONA });
    expect(connection).toMatchObject({ source: "cloudflare", resourceId: ZONA, status: "active", dayBasis: "cf:UTC" });
    expect(JSON.stringify(connection)).not.toContain(TOKEN);
    expect(await s.data.connections.readCredentials(connection.id)).toBe(TOKEN);
    await unlinkCloudflareZone(s.deps, { workspaceId: s.workspaceId, connectionId: connection.id });
    expect(await s.data.connections.readCredentials(connection.id)).toBeFalsy();
    expect((await s.data.connections.get(connection.id))?.status).toBe("revoked");
  });

  it("rechaza una zona que el token no ve", async () => {
    const s = await montar();
    await expect(linkCloudflareZone(s.deps, { ...s.entrada, zoneId: "f".repeat(32) })).rejects.toMatchObject({ code: "zona_no_disponible" });
  });

  it("con el módulo apagado no sale ninguna petición", async () => {
    const s = await montar();
    await s.data.modules.setForSite(s.site.id, "analiticas", false);
    await expect(listCloudflareZones(s.deps, s.entrada)).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(s.llamadas).toHaveLength(0);
  });
});
