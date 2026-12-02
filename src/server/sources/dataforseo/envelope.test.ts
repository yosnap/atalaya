import { describe, expect, it } from "vitest";
import { AuthExpiredError, NotFoundError, QuotaExceededError, TransientError } from "../../connectors/source-reader";
import { DataforseoRejectedError, errorFromDataforseoCode, parseDataforseoResponse } from "./envelope";

const respuesta = (cuerpo: unknown, status = 200) => ({ status, headers: {}, body: JSON.stringify(cuerpo) });

describe("sobre de DataForSEO", () => {
  it("devuelve el coste real y las tareas", () => {
    const r = parseDataforseoResponse(respuesta({ status_code: 20000, cost: 0.02, tasks: [{ id: "t1", status_code: 20000, cost: 0.02, result: [{ a: 1 }] }] }));
    expect(r).toEqual({ cost: 0.02, tasks: [{ id: "t1", statusCode: 20000, cost: 0.02, result: [{ a: 1 }] }] });
  });

  it("suma el coste de las tareas si el sobre no lo trae y acepta tarea creada", () => {
    const r = parseDataforseoResponse(respuesta({ status_code: 20000, tasks: [{ id: "t1", status_code: 20100, cost: 0.5, result: null }] }));
    expect(r.cost).toBe(0.5);
  });

  it.each([
    [40100, AuthExpiredError],
    [40104, AuthExpiredError],
    [40201, AuthExpiredError],
    [40207, AuthExpiredError],
    [40200, QuotaExceededError],
    [40202, QuotaExceededError],
    [40203, QuotaExceededError],
    [40209, QuotaExceededError],
    [40210, QuotaExceededError],
    [40400, NotFoundError],
    [40601, TransientError],
    [40602, TransientError],
    [40103, TransientError],
    [50401, TransientError],
    [50000, TransientError],
    [40501, DataforseoRejectedError],
  ])("el código %i se traduce a su error tipado", (codigo, clase) => {
    expect(errorFromDataforseoCode(codigo)).toBeInstanceOf(clase);
  });

  it("un error por tarea con HTTP 200 se lanza y no copia el cuerpo", () => {
    const secreto = "canario-cuerpo";
    const cuerpo = { status_code: 20000, status_message: secreto, tasks: [{ status_code: 40210, status_message: secreto }] };
    const error = (() => {
      try {
        parseDataforseoResponse(respuesta(cuerpo));
      } catch (e) {
        return e as Error;
      }
    })();
    expect(error).toBeInstanceOf(QuotaExceededError);
    expect(JSON.stringify([error?.message, error])).not.toContain(secreto);
  });

  it("HTTP 402 es saldo agotado y un cuerpo ilegible es pasajero", () => {
    expect(() => parseDataforseoResponse(respuesta({}, 402))).toThrow(QuotaExceededError);
    expect(() => parseDataforseoResponse({ status: 200, headers: {}, body: "<html>" })).toThrow(TransientError);
    expect(() => parseDataforseoResponse({ status: 401, headers: {}, body: "" })).toThrow(AuthExpiredError);
  });
});
