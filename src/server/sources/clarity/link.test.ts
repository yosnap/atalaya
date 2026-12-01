import { describe, expect, it } from "vitest";
import { ModuleDisabledError, type ConnectorRequest, type ConnectorResponse } from "../../connectors/connector";
import { closeDatabasesAfterAll, testKeyring, webDb } from "../../db/test/helpers";
import { forWorkspace } from "../../db";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { ClarityError, linkClarityProject, unlinkClarityProject } from "./link";
import dia from "./fixtures/dia.json";

closeDatabasesAfterAll();

const TOKEN = "eyJcanarioClarityAAAA.eyJcanarioClarityBBBB.firmaCanario";

async function montar(respuesta: ConnectorResponse = { status: 200, headers: {}, body: JSON.stringify(dia) }) {
  const s = await seedSpaceWithSite();
  await s.data.modules.setForWorkspace("analiticas", true);
  await s.data.modules.setForSite(s.site.id, "analiticas", true);
  const llamadas: ConnectorRequest[] = [];
  const deps = { db: webDb(), getData: (w: string) => forWorkspace(webDb(), w, testKeyring), transport: async (p: ConnectorRequest) => (llamadas.push(p), respuesta) };
  return { ...s, deps, llamadas };
}

describe("enlace de Clarity", () => {
  it("verifica el token, lo guarda cifrado y no pide relleno", async () => {
    const s = await montar();
    const { connection } = await linkClarityProject(s.deps, { workspaceId: s.workspaceId, siteId: s.site.id, projectId: "abc123xyz9", token: TOKEN });
    expect(connection.status).toBe("active");
    expect(connection.dayBasis).toBe("clarity:UTC");
    expect(JSON.stringify(connection)).not.toContain(TOKEN);
    expect(await s.data.connections.readCredentials(connection.id)).toBe(TOKEN);
    expect(s.llamadas).toHaveLength(1);
  });

  it("un token rechazado da un aviso accionable sin el valor y no guarda nada", async () => {
    const s = await montar({ status: 401, headers: {}, body: TOKEN });
    const e = await linkClarityProject(s.deps, { workspaceId: s.workspaceId, siteId: s.site.id, projectId: "abc123xyz9", token: TOKEN }).catch((x: Error) => x);
    expect(e).toBeInstanceOf(ClarityError);
    expect((e as Error).message).not.toContain(TOKEN);
    expect(await s.data.connections.list(s.site.id)).toHaveLength(0);
  });

  it("con el módulo apagado no sale ninguna petición", async () => {
    const s = await montar();
    await s.data.modules.setForSite(s.site.id, "analiticas", false);
    await expect(linkClarityProject(s.deps, { workspaceId: s.workspaceId, siteId: s.site.id, projectId: "abc123xyz9", token: TOKEN })).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(s.llamadas).toHaveLength(0);
  });

  it("desvincular descarta el token y conserva la conexión revocada", async () => {
    const s = await montar();
    const { connection } = await linkClarityProject(s.deps, { workspaceId: s.workspaceId, siteId: s.site.id, projectId: "abc123xyz9", token: TOKEN });
    await unlinkClarityProject(s.deps, { workspaceId: s.workspaceId, connectionId: connection.id });
    expect((await s.data.connections.get(connection.id))?.status).toBe("revoked");
    expect(await s.data.connections.readCredentials(connection.id)).toBeFalsy();
  });
});
