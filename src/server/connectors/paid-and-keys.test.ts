import { describe, expect, it } from "vitest";
import { createGuardedRequester, type ConnectorTransport } from "./connector";
import { createRecordingTransport } from "./recording-transport";
import { withReadAllowlist } from "./read-endpoints";
import { issueSpendPermit, SpendPermitRequiredError, type SpendPermit } from "./spend-permit";
import { crearDepurador } from "../redact";

const scope = { workspaceId: "e1" };
const URL_SERP = "https://api.dataforseo.com/v3/serp/google/organic/live/regular";
const BASIC = `Basic ${Buffer.from("canario@ejemplo.com:canario-contrasena-123").toString("base64")}`;
const CLAVE_GOOGLE = `AIza${"a1B2c3D4e5".repeat(3)}xYz9Q`;

const permiso = (workspaceId = "e1"): SpendPermit => issueSpendPermit({ workspaceId, kind: "posiciones", reservationId: "r1", estimatedUsd: 0.02 });

function requester(extra: Partial<Parameters<typeof createGuardedRequester>[0]> = {}) {
  const rec = createRecordingTransport({ "POST api.dataforseo.com/v3/serp/google/organic/live/regular": { body: "{}" } });
  const pedir = createGuardedRequester({ isActive: () => true, label: "dataforseo", transport: withReadAllowlist(rec.transport), ...extra } as never);
  return { rec, pedir };
}

describe("llamadas de pago", () => {
  it("sin permiso de gasto no sale ninguna petición", async () => {
    const { rec, pedir } = requester();
    await expect(pedir(scope, { url: URL_SERP, method: "POST", body: "[]" })).rejects.toBeInstanceOf(SpendPermitRequiredError);
    expect(rec.count()).toBe(0);
  });

  it("un permiso falsificado o de otro espacio no sale", async () => {
    const { rec, pedir } = requester();
    const falso = { workspaceId: "e1", kind: "posiciones", reservationId: "x", estimatedUsd: 1 } as SpendPermit;
    await expect(pedir(scope, { url: URL_SERP, method: "POST", body: "[]", spendPermit: falso })).rejects.toBeInstanceOf(SpendPermitRequiredError);
    await expect(pedir(scope, { url: URL_SERP, method: "POST", body: "[]", spendPermit: permiso("otro") })).rejects.toBeInstanceOf(SpendPermitRequiredError);
    expect(rec.count()).toBe(0);
  });

  it("con permiso emitido para el espacio sale una sola vez", async () => {
    const { rec, pedir } = requester();
    await pedir(scope, { url: URL_SERP, method: "POST", body: "[]", spendPermit: permiso() });
    expect(rec.count()).toBe(1);
  });

  it("con el módulo apagado no sale nada, ni con permiso", async () => {
    const { rec, pedir } = requester({ isActive: () => false });
    await expect(pedir(scope, { url: URL_SERP, method: "POST", body: "[]", spendPermit: permiso() })).rejects.toThrow();
    expect(rec.count()).toBe(0);
  });

  it("la llamada gratuita de saldo no exige permiso", async () => {
    const rec = createRecordingTransport({ "GET api.dataforseo.com/v3/appendix/user_data": { body: "{}" } });
    const pedir = createGuardedRequester({ isActive: () => true, label: "dataforseo", transport: withReadAllowlist(rec.transport) });
    await pedir(scope, { url: "https://api.dataforseo.com/v3/appendix/user_data" });
    expect(rec.count()).toBe(1);
  });
});

describe("credenciales que no se filtran", () => {
  it("Basic de DataForSEO: la añade el requester, no se puede pasar y se quita de los errores", async () => {
    const llamadas: string[] = [];
    const transport: ConnectorTransport = async (p) => {
      llamadas.push(p.headers?.authorization ?? "");
      throw new Error(`fallo con ${p.headers?.authorization}`);
    };
    const pedir = createGuardedRequester({ isActive: () => true, label: "dataforseo", transport, getAuthorization: () => BASIC });
    const error = (await pedir(scope, { url: "https://api.dataforseo.com/v3/appendix/user_data" }).catch((e: Error) => e)) as Error;
    expect(llamadas[0]).toBe(BASIC);
    expect(error.message).not.toContain(BASIC);
    expect(error.message).not.toContain(Buffer.from("canario@ejemplo.com:canario-contrasena-123").toString("base64"));
  });

  it("clave de Google en la consulta: la añade el requester, se rechaza si la trae el llamador y no sale en errores", async () => {
    const urls: string[] = [];
    const transport: ConnectorTransport = async (p) => {
      urls.push(p.url);
      throw new Error(`fallo en ${p.url}`);
    };
    const pedir = createGuardedRequester({ isActive: () => true, label: "crux", transport, getQueryAuth: () => ({ name: "key", value: CLAVE_GOOGLE }) });
    await expect(pedir(scope, { url: "https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=otra", method: "POST" })).rejects.toThrow(/key/);
    expect(urls).toHaveLength(0);
    const error = (await pedir(scope, { url: "https://chromeuxreport.googleapis.com/v1/records:queryRecord", method: "POST" }).catch((e: Error) => e)) as Error;
    expect(urls[0]).toContain(`key=${CLAVE_GOOGLE}`);
    expect(error.message).not.toContain(CLAVE_GOOGLE);
  });

  it("el depurador de logs oculta Basic, AIza y key= aunque no se conozcan de antemano", () => {
    const depurar = crearDepurador([]);
    const texto = JSON.stringify(depurar({ cabecera: `authorization: ${BASIC}`, url: `https://x.googleapis.com/v1?a=1&key=${CLAVE_GOOGLE}&b=2`, suelta: CLAVE_GOOGLE }));
    expect(texto).not.toContain(BASIC.slice(6));
    expect(texto).not.toContain(CLAVE_GOOGLE);
    expect(texto).toContain("a=1");
    expect(JSON.stringify(depurar("Basic configuration of the site"))).toContain("Basic configuration");
  });
});
