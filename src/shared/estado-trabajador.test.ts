import { describe, expect, it } from "vitest";
import { evaluarTrabajador } from "./estado-trabajador";

const ahora = new Date("2026-12-14T12:00:00Z");
const hace = (h: number) => new Date(ahora.getTime() - h * 3_600_000);

describe("evaluarTrabajador", () => {
  it("a las 25 horas no avisa", () => expect(evaluarTrabajador(hace(25), true, ahora).parado).toBe(false));
  it("a las 27 horas avisa", () => {
    const e = evaluarTrabajador(hace(27), true, ahora);
    expect(e).toMatchObject({ parado: true, horasDesdeUltima: 27 });
  });
  it("el umbral es estricto: 26 horas exactas no avisan", () => expect(evaluarTrabajador(hace(26), true, ahora).parado).toBe(false));
  it("sin ninguna ejecución y con fuentes conectadas avisa", () => {
    expect(evaluarTrabajador(null, true, ahora)).toEqual({ parado: true, ultimaEjecucion: null, horasDesdeUltima: null });
  });
  it("sin fuentes conectadas no avisa aunque no haya ejecuciones o sean antiguas", () => {
    expect(evaluarTrabajador(null, false, ahora).parado).toBe(false);
    expect(evaluarTrabajador(hace(500), false, ahora).parado).toBe(false);
  });
});
