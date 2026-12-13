import { describe, expect, it } from "vitest";
import { patronPaginaGsc } from "./rastreador-gsc";

function casa(patron: ReturnType<typeof patronPaginaGsc>, url: string): boolean {
  return patron.estado === "ok" && new RegExp(patron.regex).test(url);
}

describe("patronPaginaGsc", () => {
  it("una propiedad de dominio acepta www, subdominios y ambos esquemas", () => {
    const p = patronPaginaGsc("http://www.ejemplo.com/blog/", "sc-domain:ejemplo.com");
    expect(casa(p, "https://ejemplo.com/blog")).toBe(true);
    expect(casa(p, "https://www.ejemplo.com/blog/")).toBe(true);
    expect(casa(p, "https://ejemplo.com/blogs/")).toBe(false);
    expect(patronPaginaGsc("https://tienda.ejemplo.com/", "sc-domain:ejemplo.com").estado).toBe("ok");
  });

  it("una propiedad de prefijo exige el mismo host y la ruta bajo el prefijo", () => {
    expect(patronPaginaGsc("https://ejemplo.com/blog/post", "https://www.ejemplo.com/blog/").estado).toBe("ok");
    expect(patronPaginaGsc("https://ejemplo.com/tienda/", "https://ejemplo.com/blog/").estado).toBe("fuera-de-propiedad");
    expect(patronPaginaGsc("https://otro.com/blog/", "https://ejemplo.com/blog/").estado).toBe("fuera-de-propiedad");
  });

  it("un dominio que solo termina igual no pertenece a la propiedad", () => {
    expect(patronPaginaGsc("https://malejemplo.com/", "sc-domain:ejemplo.com").estado).toBe("fuera-de-propiedad");
  });

  it("escapa la ruta y rechaza lo que no es una URL http", () => {
    const p = patronPaginaGsc("https://ejemplo.com/a.b/(x)", "sc-domain:ejemplo.com");
    expect(casa(p, "https://ejemplo.com/a.b/(x)/")).toBe(true);
    expect(casa(p, "https://ejemplo.com/aXb/(x)")).toBe(false);
    expect(patronPaginaGsc("javascript:alert(1)", "sc-domain:ejemplo.com").estado).toBe("url-invalida");
  });

  it("acepta la ruta tanto codificada como con los caracteres sin codificar", () => {
    const p = patronPaginaGsc("https://ejemplo.com/caf%C3%A9/ni%C3%B1o", "sc-domain:ejemplo.com");
    expect(casa(p, "https://ejemplo.com/caf%C3%A9/ni%C3%B1o")).toBe(true);
    expect(casa(p, "https://ejemplo.com/café/niño")).toBe(true);
    expect(casa(p, "https://ejemplo.com/cafe/nino")).toBe(false);
  });
});
