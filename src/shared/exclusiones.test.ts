import { describe, expect, it } from "vitest";
import { coincidePatron, estaExcluida, patronExclusionSchema, rutaDeUrl, sugerirLegales } from "./exclusiones";

describe("patronExclusionSchema", () => {
  it("acepta rutas exactas y prefijos con * final y quita la barra final", () => {
    expect(patronExclusionSchema.parse(" /aviso-legal/ ")).toBe("/aviso-legal");
    expect(patronExclusionSchema.parse("/recursos/r/*")).toBe("/recursos/r/*");
  });
  it("normaliza a minúsculas para que /Aviso y /aviso sean una sola regla", () => {
    expect(patronExclusionSchema.parse("/Aviso-Legal/")).toBe("/aviso-legal");
    expect(patronExclusionSchema.parse("/Recursos/R/*")).toBe("/recursos/r/*");
  });
  it("rechaza /* con un mensaje que explica por qué", () => {
    const r = patronExclusionSchema.safeParse("/*");
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toContain("todo el contenido");
  });
  it.each(["", "aviso", "/a b", "/a?x=1", "/a#b", "/a*/b", "/*/b", "/a**"])("rechaza %j", (v) => {
    expect(patronExclusionSchema.safeParse(v).success).toBe(false);
  });
});

describe("coincidencia de patrones", () => {
  it("rutaDeUrl ignora dominio, consulta y ancla", () => {
    expect(rutaDeUrl("https://x.es/a/b?q=1#z")).toBe("/a/b");
    expect(rutaDeUrl("https://x.es")).toBe("/");
  });
  it("la ruta exacta no distingue barra final ni mayúsculas", () => {
    expect(coincidePatron("/aviso-legal", "/Aviso-Legal/")).toBe(true);
    expect(coincidePatron("/aviso-legal", "/aviso-legal-2")).toBe(false);
  });
  it("el prefijo cubre todo lo que cuelga de él", () => {
    expect(coincidePatron("/recursos/r/*", "/recursos/r/uno/dos")).toBe(true);
    expect(coincidePatron("/recursos/r/*", "/recursos/otro")).toBe(false);
  });
  it("estaExcluida evalúa todas las reglas y no excluye sin reglas", () => {
    expect(estaExcluida([], "https://x.es/a")).toBe(false);
    expect(estaExcluida(["/b", "/a/*"], "https://x.es/a/c?x=1")).toBe(true);
  });
});

describe("sugerirLegales", () => {
  it("solo sugiere las que existen en el rastreo, sin repetir", () => {
    expect(sugerirLegales(["/", "/cookies/", "/aviso-legal", "/aviso-legal", "/blog"])).toEqual(["/aviso-legal", "/cookies"]);
    expect(sugerirLegales(["/", "/blog"])).toEqual([]);
  });
});
