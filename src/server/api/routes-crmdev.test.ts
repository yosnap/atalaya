import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { resetAccessState } from "../auth/test/helpers";
import { saveCrmdevAccount } from "../connectors/crmdev/account";
import { createCrmdevSseDouble } from "../connectors/crmdev/sse-double";
import { forWorkspace } from "../db";
import { closeDatabasesAfterAll, ownerDb, webDb } from "../db/test/helpers";
import { apiRequest, buildApiDeps, callApi, json, seedSpace } from "./test/helpers";

afterAll(closeDatabasesAfterAll);
beforeEach(resetAccessState);

const URL_A = "https://crm.ejemplo.com/api/mcp/sse";
const CLAVE = "canario-api-crmdev-123456";

async function montar(opciones: Parameters<typeof createCrmdevSseDouble>[0] = {}) {
  const doble = createCrmdevSseDouble({ key: CLAVE, clients: [{ id: "c1", name: "Cliente A" }], projects: [{ id: "p1", name: "Web A", status: "active", clientId: "c1" }], ...opciones });
  const { deps, lines } = buildApiDeps({ transport: doble.transport });
  return { doble, deps, lines };
}

async function conCuenta(deps: ReturnType<typeof buildApiDeps>["deps"], workspaceId: string) {
  await saveCrmdevAccount({ db: webDb(), getData: (w) => forWorkspace(webDb(), w), transport: deps.transport!, logger: deps.logger }, { workspaceId, url: URL_A, key: CLAVE });
}

describe("rutas de CRMDev", () => {
  it("GET /crmdev/clientes y /crmdev/proyectos devuelven solo los campos conservados", async () => {
    const { deps } = await montar();
    const a = await seedSpace();
    await conCuenta(deps, a.workspaceId);
    const c = await json(await callApi(deps, apiRequest("/api/v1/crmdev/clientes", { key: a.key })));
    expect(c).toEqual({ data: [{ id: "c1", name: "Cliente A", logo: null }], mayHaveMore: false });
    const p = await json(await callApi(deps, apiRequest("/api/v1/crmdev/proyectos", { key: a.key })));
    expect(p.data).toEqual([{ id: "p1", name: "Web A", status: "active", clientId: "c1", logo: null }]);
    expect(JSON.stringify([c, p])).not.toContain(CLAVE);
  });

  it("sin cuenta o con la cuenta apagada responde 409 y no sale nada", async () => {
    const { deps, doble } = await montar();
    const a = await seedSpace();
    const r = await callApi(deps, apiRequest("/api/v1/crmdev/clientes", { key: a.key }));
    expect(r.status).toBe(409);
    expect((await json(r)).error.code).toBe("crmdev_inactivo");
    expect(doble.calls).toHaveLength(0);
  });

  it("un CRMDev caído da 502 con mensaje útil, sin clave, y se registra", async () => {
    const { deps, lines } = await montar();
    const a = await seedSpace();
    await conCuenta(deps, a.workspaceId);
    const roto = createCrmdevSseDouble({ key: CLAVE, streamStatus: 500 });
    const r = await callApi({ ...deps, transport: roto.transport }, apiRequest("/api/v1/crmdev/clientes", { key: a.key }));
    expect(r.status).toBe(502);
    const cuerpo = JSON.stringify(await json(r));
    expect(cuerpo).toContain("crmdev_no_disponible");
    expect(cuerpo).not.toContain(CLAVE);
    expect(lines().join("")).toContain("crmdev.lectura.fallo");
    expect(lines().join("")).not.toContain(CLAVE);
  });

  it("la cuenta de un espacio no sirve a otro: el otro recibe 409 sin salidas", async () => {
    const { deps, doble } = await montar();
    const a = await seedSpace();
    const b = await seedSpace();
    await conCuenta(deps, a.workspaceId);
    const antes = doble.calls.length;
    const r = await callApi(deps, apiRequest("/api/v1/crmdev/clientes", { key: b.key }));
    expect(r.status).toBe(409);
    expect(doble.calls.length).toBe(antes);
  });

  it("una clave solo de escritura no puede leer CRMDev (403)", async () => {
    const { deps } = await montar();
    const a = await seedSpace(["escritura:nucleo"]);
    expect((await callApi(deps, apiRequest("/api/v1/crmdev/clientes", { key: a.key }))).status).toBe(403);
  });
});

describe("PUT /sites/:id/external-refs", () => {
  const put = (deps: ReturnType<typeof buildApiDeps>["deps"], key: string, id: string, body: unknown) =>
    callApi(deps, apiRequest(`/api/v1/sites/${id}/external-refs`, { key, method: "PUT", body }));

  it("sustituye las referencias y guarda nombre y fecha", async () => {
    const { deps } = await montar();
    const a = await seedSpace();
    const web = await forWorkspace(ownerDb(), a.workspaceId).sites.create({ name: "Web", domain: "uno.ejemplo.com" });
    const refs = [{ source: "crmdev", id: "p1", org: "c1", name: "Web A", orgName: "Cliente A", nameAt: "2026-12-01T10:00:00.000Z" }];
    const r = await put(deps, a.key, web.id, { externalRefs: refs });
    expect(r.status).toBe(200);
    expect((await json(r)).data.externalRefs).toEqual(refs);
  });

  it("rechaza una referencia usada en otra web del mismo espacio con 409", async () => {
    const { deps } = await montar();
    const a = await seedSpace();
    const data = forWorkspace(ownerDb(), a.workspaceId);
    const w1 = await data.sites.create({ name: "Uno", domain: "uno.ejemplo.com" });
    const w2 = await data.sites.create({ name: "Dos", domain: "dos.ejemplo.com" });
    expect((await put(deps, a.key, w1.id, { externalRefs: [{ source: "crmdev", id: "p1" }] })).status).toBe(200);
    expect((await put(deps, a.key, w2.id, { externalRefs: [{ source: "crmdev", id: "p1" }] })).status).toBe(409);
  });

  it("el mismo id en dos espacios distintos no choca", async () => {
    const { deps } = await montar();
    const a = await seedSpace();
    const b = await seedSpace();
    const wa = await forWorkspace(ownerDb(), a.workspaceId).sites.create({ name: "A", domain: "a.ejemplo.com" });
    const wb = await forWorkspace(ownerDb(), b.workspaceId).sites.create({ name: "B", domain: "b.ejemplo.com" });
    expect((await put(deps, a.key, wa.id, { externalRefs: [{ source: "crmdev", id: "p1" }] })).status).toBe(200);
    expect((await put(deps, b.key, wb.id, { externalRefs: [{ source: "crmdev", id: "p1" }] })).status).toBe(200);
  });

  it("admite 20 referencias y rechaza 21 con 400", async () => {
    const { deps } = await montar();
    const a = await seedSpace();
    const web = await forWorkspace(ownerDb(), a.workspaceId).sites.create({ name: "Web", domain: "uno.ejemplo.com" });
    const crear = (n: number) => Array.from({ length: n }, (_, i) => ({ source: "crmdev", id: `p${i}` }));
    expect((await put(deps, a.key, web.id, { externalRefs: crear(20) })).status).toBe(200);
    expect((await put(deps, a.key, web.id, { externalRefs: crear(21) })).status).toBe(400);
  });

  it("una clave de otro espacio no toca la web ajena (404) y una clave de lectura no escribe (403)", async () => {
    const { deps } = await montar();
    const a = await seedSpace();
    const b = await seedSpace();
    const lectura = await seedSpace(["lectura"]);
    const web = await forWorkspace(ownerDb(), a.workspaceId).sites.create({ name: "Web", domain: "uno.ejemplo.com" });
    expect((await put(deps, b.key, web.id, { externalRefs: [] })).status).toBe(404);
    expect((await put(deps, lectura.key, web.id, { externalRefs: [] })).status).toBe(403);
  });
});
