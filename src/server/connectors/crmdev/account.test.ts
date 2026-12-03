import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { ConnectorInactiveError } from "../connector";
import { closeDatabasesAfterAll, testKeyring, webDb } from "../../db/test/helpers";
import { forWorkspace } from "../../db";
import { providerAccount } from "../../db/schema/accounts";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { crearLogger } from "../../logger";
import { CrmdevKeyRequiredError, getCrmdevClient, getCrmdevState, listCrmdevClients, saveCrmdevAccount, setCrmdevEnabled } from "./account";
import { createCrmdevSseDouble } from "./sse-double";
import { Writable } from "node:stream";

closeDatabasesAfterAll();

const URL_A = "https://crm.ejemplo.com/api/mcp/sse";
const CLAVE = "canario-clave-crmdev-e2e-777";

async function montar(opciones: Parameters<typeof createCrmdevSseDouble>[0] = {}) {
  const s = await seedSpaceWithSite();
  const doble = createCrmdevSseDouble({ key: CLAVE, clients: [{ id: "c1", name: "Cliente Uno" }], ...opciones });
  const lineas: string[] = [];
  const logger = crearLogger({ level: "debug", destino: new Writable({ write(c, _e, cb) { lineas.push(String(c)); cb(); } }) });
  const deps = { db: webDb(), getData: (w: string) => forWorkspace(webDb(), w, testKeyring), transport: doble.transport, logger };
  return { ...s, doble, deps, lineas };
}

describe("cuenta de CRMDev", () => {
  it("guarda la cuenta tras verificar la clave y la cifra: URL y clave nunca van en claro", async () => {
    const s = await montar();
    const estado = await saveCrmdevAccount(s.deps, { workspaceId: s.workspaceId, url: URL_A, key: CLAVE });
    expect(estado).toMatchObject({ configurada: true, url: URL_A, enabled: true, status: "activa" });
    expect(JSON.stringify(estado)).not.toContain(CLAVE);
    const [fila] = await webDb().select().from(providerAccount).where(eq(providerAccount.workspaceId, s.workspaceId));
    expect(fila!.credentialsEncrypted).toBeTruthy();
    expect(JSON.stringify(fila)).not.toContain(CLAVE);
    expect(JSON.stringify(fila)).not.toContain("/api/mcp/sse");
    expect(s.lineas.join("")).not.toContain(CLAVE);
  });

  it("no guarda nada si CRMDev rechaza la clave, y el error no lleva la clave", async () => {
    const s = await montar({ key: "otra" });
    const e = await saveCrmdevAccount(s.deps, { workspaceId: s.workspaceId, url: URL_A, key: CLAVE }).catch((x: Error) => x);
    expect(e).toMatchObject({ code: "clave_invalida" });
    expect((e as Error).message).not.toContain(CLAVE);
    expect((await getCrmdevState(s.deps, s.workspaceId)).configurada).toBe(false);
    expect(s.lineas.join("")).not.toContain(CLAVE);
  });

  it("cambiar la URL exige pegar de nuevo la clave y no sale ninguna petición", async () => {
    const s = await montar();
    await saveCrmdevAccount(s.deps, { workspaceId: s.workspaceId, url: URL_A, key: CLAVE });
    const antes = s.doble.calls.length;
    await expect(saveCrmdevAccount(s.deps, { workspaceId: s.workspaceId, url: "https://otro.ejemplo.com/api/mcp/sse" })).rejects.toBeInstanceOf(CrmdevKeyRequiredError);
    expect(s.doble.calls.length).toBe(antes);
    // Con la misma URL, la clave guardada se conserva sin volver a pegarla.
    expect((await saveCrmdevAccount(s.deps, { workspaceId: s.workspaceId, url: URL_A })).configurada).toBe(true);
  });

  it("sin cuenta previa la clave es obligatoria", async () => {
    const s = await montar();
    await expect(saveCrmdevAccount(s.deps, { workspaceId: s.workspaceId, url: URL_A })).rejects.toBeInstanceOf(CrmdevKeyRequiredError);
  });

  it("rechaza URL con IP privada, http, credenciales, puerto o ruta distinta", async () => {
    const s = await montar();
    for (const url of ["https://10.0.0.5/api/mcp/sse", "https://127.0.0.1/api/mcp/sse", "https://localhost/api/mcp/sse", "http://crm.ejemplo.com/api/mcp/sse", "https://u:p@crm.ejemplo.com/api/mcp/sse", "https://crm.ejemplo.com:8443/api/mcp/sse", "https://crm.ejemplo.com/otra"]) {
      await expect(saveCrmdevAccount(s.deps, { workspaceId: s.workspaceId, url, key: CLAVE })).rejects.toBeInstanceOf(ZodError);
    }
    expect(s.doble.calls).toHaveLength(0);
  });

  it("sin cuenta, o con la cuenta apagada, hay cero salidas", async () => {
    const s = await montar();
    await expect(listCrmdevClients(s.deps, s.workspaceId)).rejects.toBeInstanceOf(ConnectorInactiveError);
    await saveCrmdevAccount(s.deps, { workspaceId: s.workspaceId, url: URL_A, key: CLAVE });
    const antes = s.doble.calls.length;
    await setCrmdevEnabled(s.deps, { workspaceId: s.workspaceId, enabled: false });
    await expect(listCrmdevClients(s.deps, s.workspaceId)).rejects.toBeInstanceOf(ConnectorInactiveError);
    await expect(getCrmdevClient(s.deps, s.workspaceId)).rejects.toBeInstanceOf(ConnectorInactiveError);
    expect(s.doble.calls.length).toBe(antes);
    await setCrmdevEnabled(s.deps, { workspaceId: s.workspaceId, enabled: true });
    expect((await listCrmdevClients(s.deps, s.workspaceId)).items).toEqual([{ id: "c1", name: "Cliente Uno", logo: null }]);
  });

  it("la cuenta de un espacio no sirve a otro", async () => {
    const a = await montar();
    const b = await seedSpaceWithSite();
    await saveCrmdevAccount(a.deps, { workspaceId: a.workspaceId, url: URL_A, key: CLAVE });
    expect((await getCrmdevState(a.deps, b.workspaceId)).configurada).toBe(false);
    await expect(listCrmdevClients(a.deps, b.workspaceId)).rejects.toBeInstanceOf(ConnectorInactiveError);
  });

  it("un fallo de CRMDev se registra con contexto y sin la clave", async () => {
    const s = await montar();
    await saveCrmdevAccount(s.deps, { workspaceId: s.workspaceId, url: URL_A, key: CLAVE });
    const roto = { ...s.deps, transport: createCrmdevSseDouble({ key: CLAVE, streamStatus: 500 }).transport };
    await expect(listCrmdevClients(roto, s.workspaceId)).rejects.toMatchObject({ code: "no_disponible" });
    const log = s.lineas.join("");
    expect(log).toContain("crmdev.lectura.fallo");
    expect(log).not.toContain(CLAVE);
  });
});
