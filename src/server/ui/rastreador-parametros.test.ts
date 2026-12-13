import { beforeEach, describe, expect, it, vi } from "vitest";

const logger = { warn: vi.fn() };
vi.mock("../logger", () => ({ getLogger: () => logger }));

import { registrarParametrosCorregidos } from "./rastreador-parametros";

beforeEach(() => logger.warn.mockClear());

describe("parámetros corregidos del rastreador", () => {
  it("avisa de lo que se ha sustituido, con contexto, y devuelve los campos", () => {
    const campos = registrarParametrosCorregidos("rastreador.enlaces", { filtro: "zzz", orden: "url", pagina: "abc" }, { filtro: "todos", orden: "url", pagina: 1 }, { siteId: "s" });
    expect(campos).toEqual(["filtro", "pagina"]);
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ evento: "rastreador.parametros_corregidos", accion: "rastreador.enlaces", siteId: "s", recibidos: { filtro: "zzz", pagina: "abc" } }), expect.any(String));
  });

  it("no avisa si no falta nada ni si el valor llega vacío", () => {
    expect(registrarParametrosCorregidos("x", { filtro: "todos", pagina: 2, q: "" }, { filtro: "todos", pagina: 2, q: "" })).toEqual([]);
    expect(registrarParametrosCorregidos("x", {}, { filtro: "todos" })).toEqual([]);
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
