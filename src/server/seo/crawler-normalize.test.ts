import { describe, expect, it } from "vitest";
import { acotarTexto, alcanceDe, normalizarDestino, canonicaApuntaAOtra } from "./crawler-normalize";

describe("normalizarDestino", () => {
  it("unifica fragmento, mayúsculas del host, barra final y orden de parámetros", () => {
    const a = normalizarDestino("HTTPS://Tienda.ES/ruta/?b=2&a=1#seccion");
    expect(a).toEqual({ url: "https://tienda.es/ruta?a=1&b=2", scheme: "https" });
    expect(normalizarDestino("https://tienda.es/")?.url).toBe("https://tienda.es/");
  });
  it("resuelve rutas relativas contra la página de origen", () => {
    expect(normalizarDestino("/a/b/", "https://tienda.es/x")?.url).toBe("https://tienda.es/a/b");
  });
  it("conserva mailto y tel sin parámetros y reduce data a su tipo", () => {
    expect(normalizarDestino("mailto:Info@Tienda.es?subject=hola")).toEqual({ url: "mailto:info@tienda.es", scheme: "mailto" });
    expect(normalizarDestino("tel:+34 600")?.scheme).toBe("tel");
    expect(normalizarDestino("data:image/png;base64,AAAA")).toEqual({ url: "data:image/png", scheme: "data" });
  });
  it("descarta lo vacío o ilegible y recorta la longitud", () => {
    expect(normalizarDestino("  ")).toBeUndefined();
    expect(normalizarDestino("http://")).toBeUndefined();
    expect(normalizarDestino(`https://a.es/${"x".repeat(5000)}`)!.url.length).toBe(2048);
  });
});

describe("alcanceDe y acotarTexto", () => {
  it("trata www y sin www como el mismo host", () => {
    expect(alcanceDe(normalizarDestino("https://www.tienda.es/a")!, "tienda.es")).toBe("interno");
    expect(alcanceDe(normalizarDestino("https://otra.com")!, "tienda.es")).toBe("externo");
    expect(alcanceDe(normalizarDestino("mailto:a@b.c")!, "tienda.es")).toBe("externo");
  });
  it("acota el texto de fuera sin saltos de línea", () => {
    expect(acotarTexto("  a \n\n b  ", 10)).toBe("a b");
    expect(acotarTexto("   ", 10)).toBeNull();
    expect(acotarTexto("x".repeat(20), 5)).toBe("xxxxx");
  });
});

describe("canonicaApuntaAOtra", () => {
  it("usa la misma normalización que los destinos: barra final, mayúsculas, ancla y parámetros no cuentan", () => {
    expect(canonicaApuntaAOtra("https://tienda.es/a", "https://TIENDA.es/a/#x")).toBe(false);
    expect(canonicaApuntaAOtra("https://tienda.es/a?b=2&a=1", "https://tienda.es/a?a=1&b=2")).toBe(false);
    expect(canonicaApuntaAOtra("https://tienda.es/a", "/a")).toBe(false);
    expect(canonicaApuntaAOtra("https://tienda.es/a", "https://tienda.es/b")).toBe(true);
  });
  it("sin canonical o ilegible no cuenta", () => {
    expect(canonicaApuntaAOtra("https://tienda.es/a", undefined)).toBe(false);
    expect(canonicaApuntaAOtra("https://tienda.es/a", "  ")).toBe(false);
  });
});
