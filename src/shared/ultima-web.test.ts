import { describe, expect, it } from "vitest";
import { elegirWebInicial } from "./ultima-web";

const webs = [{ id: "a" }, { id: "b" }, { id: "c" }];

describe("elegirWebInicial", () => {
  it("usa la web de la cookie si es accesible", () => {
    expect(elegirWebInicial("b", webs)).toBe("b");
  });
  it("cae en la primera accesible sin cookie", () => {
    expect(elegirWebInicial(undefined, webs)).toBe("a");
    expect(elegirWebInicial("", webs)).toBe("a");
  });
  it("ignora una cookie de una web que no es accesible (otro espacio, permiso retirado o valor manipulado)", () => {
    expect(elegirWebInicial("z", webs)).toBe("a");
    expect(elegirWebInicial("../../etc", webs)).toBe("a");
  });
  it("sin webs accesibles devuelve null aunque haya cookie", () => {
    expect(elegirWebInicial("a", [])).toBeNull();
    expect(elegirWebInicial(undefined, [])).toBeNull();
  });
});
