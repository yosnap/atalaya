import { describe, expect, it } from "vitest";
import { leerBorrador } from "./drafts";

describe("borradores", () => {
  const inicial = { name: "", domain: "" };

  it("sin borrador devuelve los valores iniciales", () => {
    expect(leerBorrador("", inicial)).toBe(inicial);
  });

  it("mezcla lo guardado con los valores iniciales", () => {
    expect(leerBorrador('{"name":"Casa"}', inicial)).toEqual({ name: "Casa", domain: "" });
  });

  it.each([["no es json"], ["null"], ["3"]])("ignora un contenido dañado %j", (texto) => {
    expect(leerBorrador(texto, inicial)).toBe(inicial);
  });
});
