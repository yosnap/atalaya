import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({ opciones: undefined as Record<string, unknown> | undefined, cuerpoEnviado: undefined as unknown, respuesta: undefined as (() => EventEmitter) | undefined }));

vi.mock("node:https", () => ({
  request: (_url: unknown, opciones: Record<string, unknown>, alResponder: (r: EventEmitter) => void) => {
    estado.opciones = opciones;
    const peticion = Object.assign(new EventEmitter(), {
      end(cuerpo?: unknown) {
        estado.cuerpoEnviado = cuerpo;
        const r = estado.respuesta!();
        alResponder(r);
        queueMicrotask(() => r.emit("__enviar"));
      },
    });
    return peticion;
  },
}));

import { ResponseTooLargeError } from "./connector";
import { safeFetchTransport } from "./safe-fetch";

function respuesta(trozos: string[], cabeceras: Record<string, string> = {}, status = 200) {
  estado.respuesta = () => {
    const r = Object.assign(new EventEmitter(), { statusCode: status, headers: cabeceras, destroy: vi.fn() });
    r.once("__enviar", () => {
      for (const t of trozos) r.emit("data", Buffer.from(t));
      r.emit("end");
    });
    return r;
  };
}

describe("transporte seguro con cuerpo y límites", () => {
  beforeEach(() => {
    estado.opciones = undefined;
    estado.cuerpoEnviado = undefined;
  });

  it("el cuerpo POST y las cabeceras llegan a la conexión", async () => {
    respuesta(['{"ok":true}']);
    const r = await safeFetchTransport({ url: "https://api.ejemplo.com/x", method: "POST", body: '{"a":1}', headers: { "Content-Type": "application/json", Authorization: "Bearer t" } });
    expect(r.body).toBe('{"ok":true}');
    expect(estado.cuerpoEnviado).toBe('{"a":1}');
    expect(estado.opciones).toMatchObject({ method: "POST", headers: { "content-type": "application/json", authorization: "Bearer t", "content-length": "7" } });
  });

  it("una respuesta mayor que maxBytes falla con ResponseTooLarge y no se devuelve cortada", async () => {
    respuesta(["aaaa", "bbbb", "cccc"]);
    await expect(safeFetchTransport({ url: "https://api.ejemplo.com/", maxBytes: 10 })).rejects.toBeInstanceOf(ResponseTooLargeError);
  });

  it("un content-length declarado mayor que maxBytes falla sin leer", async () => {
    respuesta([], { "content-length": "999" });
    await expect(safeFetchTransport({ url: "https://api.ejemplo.com/", maxBytes: 10 })).rejects.toBeInstanceOf(ResponseTooLargeError);
  });

  it("una respuesta justo en el máximo se devuelve entera", async () => {
    respuesta(["aaaaa", "bbbbb"]);
    expect((await safeFetchTransport({ url: "https://api.ejemplo.com/", maxBytes: 10 })).body).toBe("aaaaabbbbb");
  });

  it("no sigue redirecciones: devuelve el 3xx tal cual", async () => {
    respuesta([], { location: "https://127.0.0.1/" }, 302);
    const r = await safeFetchTransport({ url: "https://api.ejemplo.com/" });
    expect(r.status).toBe(302);
    expect(r.headers.location).toBe("https://127.0.0.1/");
  });

  it("el tiempo máximo por llamada se aplica y rechaza cuerpos salientes enormes", async () => {
    respuesta(["x"]);
    await safeFetchTransport({ url: "https://api.ejemplo.com/", timeoutMs: 50 });
    expect(estado.opciones?.signal).toBeInstanceOf(AbortSignal);
    await expect(safeFetchTransport({ url: "https://api.ejemplo.com/", method: "POST", body: "x".repeat(1024 * 1024 + 1) })).rejects.toThrow(/cuerpo/);
  });

  it("sigue bloqueando destinos privados con el módulo simulado", async () => {
    await expect(safeFetchTransport({ url: "https://10.0.0.1/", method: "POST", body: "{}" })).rejects.toThrow(/dirección privada/);
  });

  describe("modo flujo", () => {
    it("entrega cada trozo al manejador sin acumular el cuerpo", async () => {
      respuesta(["event: a\n\n", "event: b\n\n"]);
      const recibidos: string[] = [];
      const r = await safeFetchTransport({ url: "https://api.ejemplo.com/", onData: (t) => recibidos.push(t) });
      expect(recibidos).toEqual(["event: a\n\n", "event: b\n\n"]);
      expect(r).toMatchObject({ status: 200, body: "" });
    });

    it("corta el flujo con ResponseTooLarge al superar los bytes totales", async () => {
      respuesta(["aaaa", "bbbb", "cccc"]);
      const recibidos: string[] = [];
      await expect(safeFetchTransport({ url: "https://api.ejemplo.com/", maxBytes: 10, onData: (t) => recibidos.push(t) })).rejects.toBeInstanceOf(ResponseTooLargeError);
      expect(recibidos).toEqual(["aaaa", "bbbb"]);
    });

    it("el manejador puede cerrar el flujo y no recibe más trozos", async () => {
      respuesta(["uno", "dos"]);
      const recibidos: string[] = [];
      const r = await safeFetchTransport({ url: "https://api.ejemplo.com/", onData: (t, parar) => { recibidos.push(t); parar(); } });
      expect(recibidos).toEqual(["uno"]);
      expect(r.status).toBe(200);
    });

    it("con un estado que no es 2xx no entrega nada y no sigue redirecciones", async () => {
      respuesta(["secreto"], { location: "https://127.0.0.1/" }, 302);
      const recibidos: string[] = [];
      const r = await safeFetchTransport({ url: "https://api.ejemplo.com/", onData: (t) => recibidos.push(t) });
      expect(r.status).toBe(302);
      expect(recibidos).toEqual([]);
    });
  });
});
