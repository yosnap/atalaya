import { describe, expect, it } from "vitest";
import { mapUiError } from "../server/ui/ui-errors";
import { exigirUrlDeLaWeb, filtrarIndexacion, urlEsDeLaWeb, type FilaIndexacionUi } from "./indexacion-ui";

const fila = (url: string, estado: FilaIndexacionUi["estado"], palabras: string[] = []): FilaIndexacionUi => ({ url, estado, cobertura: null, error: null, palabras, inspeccionadaEn: null });
const filas = [fila("https://e.com/a", "indexada", ["zapatos"]), fila("https://e.com/b", "no-indexada"), fila("https://e.com/c", "pendiente")];

describe("filtro de indexación", () => {
  it("filtra por estado y por texto de URL o palabra clave", () => {
    expect(filtrarIndexacion(filas, { estado: "todas" })).toHaveLength(3);
    expect(filtrarIndexacion(filas, { estado: "no-indexada" }).map((f) => f.url)).toEqual(["https://e.com/b"]);
    expect(filtrarIndexacion(filas, { estado: "todas", q: "ZAPA" }).map((f) => f.url)).toEqual(["https://e.com/a"]);
    expect(filtrarIndexacion(filas, { estado: "indexada", q: "/b" })).toEqual([]);
  });
});

describe("URL de la web", () => {
  it("acepta el dominio con o sin www. y rechaza otros hosts, incluidos los que lo contienen", () => {
    expect(urlEsDeLaWeb("https://ejemplo.com/a", "ejemplo.com")).toBe(true);
    expect(urlEsDeLaWeb("https://www.EJEMPLO.com/a?x=1", "ejemplo.com")).toBe(true);
    expect(urlEsDeLaWeb("https://ejemplo.com.evil.test/a", "ejemplo.com")).toBe(false);
    expect(urlEsDeLaWeb("https://evil.test/ejemplo.com", "ejemplo.com")).toBe(false);
    expect(urlEsDeLaWeb("https://blog.ejemplo.com/a", "ejemplo.com")).toBe(false);
    expect(urlEsDeLaWeb("no es una url", "ejemplo.com")).toBe(false);
  });

  it("una URL ajena se rechaza como error del campo url", () => {
    expect(() => exigirUrlDeLaWeb("https://ejemplo.com/a", "ejemplo.com")).not.toThrow();
    let capturado: unknown;
    try {
      exigirUrlDeLaWeb("https://ajena.test/a", "ejemplo.com");
    } catch (e) {
      capturado = e;
    }
    const { error } = mapUiError(capturado);
    expect(error.code).toBe("validacion");
    expect(error.fields?.url?.[0]).toContain("ejemplo.com");
  });
});
