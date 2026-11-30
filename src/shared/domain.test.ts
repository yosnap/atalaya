import { describe, expect, it } from "vitest";
import { type DominioInvalidoError, domainSchema, normalizeDomain } from "./domain";

const motivoDe = (entrada: string) => {
  try {
    normalizeDomain(entrada);
  } catch (error) {
    return (error as DominioInvalidoError).motivo;
  }
  return undefined;
};

describe("normalizeDomain", () => {
  it("pasa a minúsculas y quita esquema, ruta, puerto y credenciales", () => {
    expect(normalizeDomain("HTTPS://Usuario:clave@Ejemplo.COM:8443/ruta?x=1#a")).toBe("ejemplo.com");
  });

  it("quita el prefijo www. y respeta el resto de subdominios", () => {
    expect(normalizeDomain("www.ejemplo.com")).toBe("ejemplo.com");
    expect(normalizeDomain("blog.ejemplo.com")).toBe("blog.ejemplo.com");
    expect(normalizeDomain("www.blog.ejemplo.com")).toBe("blog.ejemplo.com");
    // Si al quitar www. no queda un punto, "www" es una etiqueta más del dominio.
    expect(normalizeDomain("www.com")).toBe("www.com");
  });

  it("convierte los nombres internacionales a punycode", () => {
    expect(normalizeDomain("Bücher.example.com")).toBe("xn--bcher-kva.example.com");
    expect(normalizeDomain("https://www.camión.es/")).toBe("xn--camin-3ta.es");
  });

  it("ignora el punto final", () => {
    expect(normalizeDomain("ejemplo.com.")).toBe("ejemplo.com");
  });

  it("rechaza direcciones IP en cualquier notación", () => {
    for (const ip of ["192.168.0.1", "http://10.0.0.1:3000", "[::1]", "http://[2001:db8::1]/", "2130706433", "0x7f.0.0.1"]) {
      expect(motivoDe(ip), ip).toBe("ip");
    }
  });

  it("rechaza localhost y los sufijos de uso interno", () => {
    expect(motivoDe("localhost")).toBe("sin-punto");
    expect(motivoDe("app.localhost")).toBe("interno");
    expect(motivoDe("servidor.local")).toBe("interno");
    expect(motivoDe("miweb.internal")).toBe("interno");
  });

  it("rechaza nombres sin punto, vacíos, con otro esquema y con formato inválido", () => {
    expect(motivoDe("intranet")).toBe("sin-punto");
    expect(motivoDe("   ")).toBe("vacio");
    expect(motivoDe("ftp://ejemplo.com")).toBe("esquema");
    expect(motivoDe("http://")).toBe("formato");
    expect(motivoDe("ejem plo.com")).toBe("formato");
  });

  it("rechaza dominios demasiado largos", () => {
    expect(motivoDe(`${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(60)}.${"e".repeat(60)}.com`)).toBe("largo");
  });
});

describe("domainSchema", () => {
  it("devuelve el dominio normalizado", () => {
    expect(domainSchema.parse("WWW.Ejemplo.com")).toBe("ejemplo.com");
  });

  it("informa del motivo como incidencia de validación", () => {
    const resultado = domainSchema.safeParse("192.168.1.1");
    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues[0]?.message).toMatch(/dirección IP/);
  });
});
