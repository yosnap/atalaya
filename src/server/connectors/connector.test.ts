import { describe, expect, it, vi } from "vitest";
import { ConnectorInactiveError, createGuardedRequester, ModuleDisabledError, type ConnectorRequest, type ConnectorTransport } from "./connector";

const scope = { workspaceId: "espacio-1" };
const CANARIO = "Bearer ya29.canario-secreto-de-prueba";

function transporteContador(respuesta: Partial<{ status: number; body: string }> = {}) {
  const llamadas: ConnectorRequest[] = [];
  const transport: ConnectorTransport = async (peticion) => {
    llamadas.push(peticion);
    return { status: respuesta.status ?? 200, headers: {}, body: respuesta.body ?? "{}" };
  };
  return { transport, llamadas };
}

describe("requester con cerrojo", () => {
  it("con el predicado en falso no hay ninguna salida", async () => {
    const { transport, llamadas } = transporteContador();
    const pedir = createGuardedRequester({ isActive: () => false, label: "crmdev", transport });
    await expect(pedir(scope, { url: "https://api.ejemplo.com/" })).rejects.toBeInstanceOf(ConnectorInactiveError);
    const conModulo = createGuardedRequester({ isActive: () => false, module: "seo", transport });
    await expect(conModulo(scope, { url: "https://api.ejemplo.com/" })).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(llamadas).toHaveLength(0);
  });

  it("con el predicado en verdadero pasa cuerpo, cabeceras y límites al transporte", async () => {
    const { transport, llamadas } = transporteContador();
    const pedir = createGuardedRequester({ isActive: async () => true, label: "ga4", transport });
    await pedir(scope, { url: "https://api.ejemplo.com/x", method: "POST", body: '{"a":1}', headers: { "content-type": "application/json" }, timeoutMs: 1234, maxBytes: 99 });
    expect(llamadas[0]).toMatchObject({ method: "POST", body: '{"a":1}', timeoutMs: 1234, maxBytes: 99, headers: { "content-type": "application/json" } });
  });

  it("solo el requester añade Authorization; el llamador no puede pasarla", async () => {
    const { transport, llamadas } = transporteContador();
    const pedir = createGuardedRequester({ isActive: () => true, label: "ga4", transport, getAuthorization: () => CANARIO });
    await expect(pedir(scope, { url: "https://a.com/", headers: { Authorization: "Bearer otro" } })).rejects.toThrow(/Authorization/);
    expect(llamadas).toHaveLength(0);
    await pedir(scope, { url: "https://a.com/" });
    expect(llamadas[0]?.headers?.authorization).toBe(CANARIO);
  });

  it("la credencial no aparece en los errores ni en los logs", async () => {
    const transport: ConnectorTransport = async (peticion) => {
      throw new Error(`fallo con ${peticion.headers?.authorization}`);
    };
    const pedir = createGuardedRequester({ isActive: () => true, label: "ga4", transport, getAuthorization: () => CANARIO });
    const error = await pedir(scope, { url: "https://a.com/" }).catch((e: Error) => e);
    expect((error as Error).message).not.toContain("canario-secreto");
    expect(JSON.stringify(error)).not.toContain("canario-secreto");
    const registro = vi.fn();
    registro(error);
    expect(JSON.stringify(registro.mock.calls)).not.toContain("canario-secreto");
  });

  it("rechaza un cuerpo saliente mayor que el máximo sin salir", async () => {
    const { transport, llamadas } = transporteContador();
    const pedir = createGuardedRequester({ isActive: () => true, label: "ga4", transport });
    await expect(pedir(scope, { url: "https://a.com/", method: "POST", body: "x".repeat(1024 * 1024 + 1) })).rejects.toThrow(/cuerpo/);
    expect(llamadas).toHaveLength(0);
  });
});
