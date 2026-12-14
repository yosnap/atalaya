import { describe, expect, it } from "vitest";
import { ordenarPorImpresiones } from "./gsc-impresiones";
import { claveUrl } from "./ganancias/cruces";

describe("ordenarPorImpresiones", () => {
  const urls = ["https://x.es/a", "https://x.es/b", "https://x.es/c", "https://x.es/d"];
  it("ordena de más a menos impresiones y deja sin dato al final con orden estable", () => {
    const mapa = new Map<string, number>([[claveUrl(urls[2]!)!, 500], [claveUrl(urls[1]!)!, 10]]);
    expect(ordenarPorImpresiones(urls, mapa)).toEqual([urls[2], urls[1], urls[0], urls[3]]);
  });
  it("sin datos conserva el orden original", () => {
    expect(ordenarPorImpresiones(urls, new Map())).toEqual(urls);
  });
});
