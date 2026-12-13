import { describe, expect, it } from "vitest";
import { busquedaRangosSchema, dispositivoPorDefecto } from "./rangos-ui";

const filas = (escritorio: number, movil: number) => [...Array.from({ length: escritorio }, () => ({ device: "escritorio" })), ...Array.from({ length: movil }, () => ({ device: "movil" }))];

describe("pestaña de dispositivo por defecto", () => {
  it("elige el dispositivo con más palabras activas; con empate o sin palabras, escritorio", () => {
    expect(dispositivoPorDefecto(filas(3, 5))).toBe("movil");
    expect(dispositivoPorDefecto(filas(5, 3))).toBe("escritorio");
    expect(dispositivoPorDefecto(filas(4, 4))).toBe("escritorio");
    expect(dispositivoPorDefecto([])).toBe("escritorio");
  });

  it("la URL sin dispositivo no fija ninguno y un valor inválido tampoco", () => {
    expect(busquedaRangosSchema.parse({}).dispositivo).toBeUndefined();
    expect(busquedaRangosSchema.parse({ dispositivo: "tablet" }).dispositivo).toBeUndefined();
    expect(busquedaRangosSchema.parse({ dispositivo: "movil" }).dispositivo).toBe("movil");
  });
});
