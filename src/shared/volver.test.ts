import { describe, expect, it } from "vitest";
import { DESTINO_POR_DEFECTO, destinoDeVolver, normalizarVolver } from "./volver";

describe("normalizarVolver", () => {
  it("acepta rutas internas con búsqueda", () => {
    expect(normalizarVolver("/webs")).toBe("/webs");
    expect(normalizarVolver("/webs?buscar=casa")).toBe("/webs?buscar=casa");
    expect(normalizarVolver("/claves-de-api/nueva#paso")).toBe("/claves-de-api/nueva#paso");
  });

  it.each([
    ["https://malo.example/webs"],
    ["http://malo.example"],
    ["//malo.example/webs"],
    ["/\\malo.example"],
    ["\\\\malo.example"],
    ["javascript:alert(1)"],
    ["webs"],
    [""],
    ["   "],
    ["/webs\n/otra"],
    ["/.//malo.example"],
    ["/a/..//malo.example"],
    ["/%2e//malo.example"],
    ["/%2E/%2e//malo.example"],
    ["/././/malo.example/webs"],
    ["/%5cmalo.example"],
    ["/%5Cmalo.example"],
    ["/\\malo.example"],
    ["/\tmalo.example"],
    ["/\t/malo.example"],
    ["/\n/malo.example"],
    ["/\r/malo.example"],
    ["/webs/..//malo.example"],
  ])("rechaza %j", (valor) => {
    expect(normalizarVolver(valor)).toBeUndefined();
  });

  it("rechaza tipos que no son texto", () => {
    expect(normalizarVolver(undefined)).toBeUndefined();
    expect(normalizarVolver(null)).toBeUndefined();
    expect(normalizarVolver(42)).toBeUndefined();
    expect(normalizarVolver({})).toBeUndefined();
  });

  it("rechaza rutas demasiado largas", () => {
    expect(normalizarVolver(`/${"a".repeat(600)}`)).toBeUndefined();
  });

  it("no devuelve a la pantalla de acceso", () => {
    expect(normalizarVolver("/acceder")).toBeUndefined();
    expect(normalizarVolver("/acceder?volver=/webs")).toBeUndefined();
  });
});

describe("destinoDeVolver", () => {
  it("usa el destino por defecto cuando no hay ruta válida", () => {
    expect(DESTINO_POR_DEFECTO).toBe("/inicio");
    expect(destinoDeVolver(undefined)).toBe("/inicio");
    expect(destinoDeVolver("//malo.example")).toBe("/inicio");
    expect(destinoDeVolver("/.//malo.example")).toBe("/inicio");
    expect(destinoDeVolver("/a/..//malo.example")).toBe("/inicio");
    expect(destinoDeVolver("/%2e//malo.example")).toBe("/inicio");
  });

  it("conserva la ruta válida", () => {
    expect(destinoDeVolver("/claves-de-api")).toBe("/claves-de-api");
  });
});
