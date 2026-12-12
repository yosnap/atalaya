import { describe, expect, it, vi } from "vitest";
import type { ConnectorRequest, ConnectorResponse, ConnectorTransport } from "../connectors/connector";
import { safeFetchTransport } from "../connectors/safe-fetch";
import { crearSemaforo, motivoDestinoNoPermitido, sondear } from "./probe";

const respuesta = (status: number, headers: Record<string, string> = {}): ConnectorResponse => ({ status, headers, body: "" });
const guion = (...respuestas: ConnectorResponse[]) => {
  const peticiones: ConnectorRequest[] = [];
  const transport: ConnectorTransport = async (p) => {
    peticiones.push(p);
    return respuestas[Math.min(peticiones.length - 1, respuestas.length - 1)]!;
  };
  return { transport, peticiones };
};

describe("sondeo de disponibilidad", () => {
  it("una respuesta 200 es correcta y no envía cookies ni cuerpo", async () => {
    const { transport, peticiones } = guion(respuesta(200));
    const r = await sondear({ dominio: "ejemplo.es", transport });
    expect(r).toMatchObject({ ok: true, statusCode: 200, error: null });
    expect(peticiones[0]!.url).toBe("https://ejemplo.es/");
    expect(Object.keys(peticiones[0]!.headers ?? {}).map((h) => h.toLowerCase())).not.toContain("cookie");
    expect(peticiones[0]!.body).toBeUndefined();
    expect(peticiones[0]!.onData).toBeTypeOf("function");
  });

  it("un 5xx es un fallo con su causa", async () => {
    const r = await sondear({ dominio: "ejemplo.es", transport: guion(respuesta(503)).transport });
    expect(r).toMatchObject({ ok: false, statusCode: 503, error: "respuesta 503" });
  });

  it("sigue una redirección dentro del dominio y revalida cada salto", async () => {
    const { transport, peticiones } = guion(respuesta(301, { location: "https://www.ejemplo.es/inicio" }), respuesta(200));
    expect((await sondear({ dominio: "ejemplo.es", transport })).ok).toBe(true);
    expect(peticiones.map((p) => p.url)).toEqual(["https://ejemplo.es/", "https://www.ejemplo.es/inicio"]);
  });

  it.each([
    ["https://otro.com/", "redirige fuera del dominio guardado"],
    ["https://127.0.0.1/", "destino privado"],
    ["https://169.254.169.254/latest", "destino privado"],
    ["http://ejemplo.es/", "solo se admite HTTPS"],
    ["https://ejemplo.es:8443/", "puerto no permitido"],
    ["https://usuario:clave@ejemplo.es/", "credenciales en la URL"],
  ])("rechaza la redirección a %s sin pedirla", async (destino, motivo) => {
    const { transport, peticiones } = guion(respuesta(302, { location: destino }), respuesta(200));
    const r = await sondear({ dominio: "ejemplo.es", transport });
    expect(r).toMatchObject({ ok: false, error: motivo });
    expect(peticiones).toHaveLength(1);
  });

  it("corta los bucles de redirección", async () => {
    const { transport } = guion(respuesta(302, { location: "https://ejemplo.es/a" }));
    expect(await sondear({ dominio: "ejemplo.es", transport })).toMatchObject({ ok: false, error: "demasiadas redirecciones" });
  });

  it("el tiempo agotado y el fallo de red se resumen sin exponer el detalle", async () => {
    const tiempo: ConnectorTransport = async () => Promise.reject(Object.assign(new Error("x"), { name: "TimeoutError" }));
    expect(await sondear({ dominio: "ejemplo.es", transport: tiempo })).toMatchObject({ ok: false, error: "tiempo agotado" });
    const red: ConnectorTransport = async () => Promise.reject(new Error("getaddrinfo ENOTFOUND secreto.interno"));
    expect(await sondear({ dominio: "ejemplo.es", transport: red })).toMatchObject({ ok: false, error: "sin conexión" });
  });

  it("el transporte real rechaza IP privadas, localhost y HTTP sin conectar", async () => {
    for (const dominio of ["127.0.0.1", "10.0.0.5", "[::1]"]) {
      const r = await sondear({ dominio, transport: safeFetchTransport, timeoutMs: 2000 });
      expect(r.ok).toBe(false);
    }
    await expect(safeFetchTransport({ url: "http://ejemplo.es/" })).rejects.toThrow(/HTTPS/);
    const local = await sondear({ dominio: "localhost", transport: safeFetchTransport, timeoutMs: 3000 });
    expect(local.ok).toBe(false);
  });

  it("limita los sondeos simultáneos", async () => {
    const semaforo = crearSemaforo(2);
    let activos = 0;
    let maximo = 0;
    const transport: ConnectorTransport = async () => {
      activos += 1;
      maximo = Math.max(maximo, activos);
      await new Promise((r) => setTimeout(r, 15));
      activos -= 1;
      return respuesta(200);
    };
    const resultados = await Promise.all(Array.from({ length: 6 }, () => sondear({ dominio: "ejemplo.es", transport, semaforo })));
    expect(resultados.every((r) => r.ok)).toBe(true);
    expect(maximo).toBe(2);
  });

  it("el destino permitido acepta el dominio con y sin www", () => {
    expect(motivoDestinoNoPermitido(new URL("https://www.ejemplo.es/x"), "ejemplo.es")).toBeNull();
    expect(motivoDestinoNoPermitido(new URL("https://evil-ejemplo.es/"), "ejemplo.es")).not.toBeNull();
    expect(vi.isMockFunction(motivoDestinoNoPermitido)).toBe(false);
  });
});
