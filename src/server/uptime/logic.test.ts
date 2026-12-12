import { describe, expect, it } from "vitest";
import { agruparEnCubos, calcularUptime, decidirIncidente, inicioDeRango, respuestaMedia, type ComprobacionResumida } from "./logic";

const t0 = new Date("2026-12-10T12:00:00Z");
const c = (min: number, ok: boolean, extra: Partial<ComprobacionResumida> = {}): ComprobacionResumida => ({ checkedAt: new Date(t0.getTime() - min * 60_000), ok, responseMs: ok ? 200 : null, ...extra });

describe("decidirIncidente", () => {
  it("con dos fallos seguidos no hace nada", () => {
    expect(decidirIncidente([c(0, false), c(10, false), c(20, true)], false)).toBe("nada");
  });
  it("con tres fallos seguidos pide la comprobación de confirmación", () => {
    expect(decidirIncidente([c(0, false), c(10, false), c(20, false)], false)).toBe("confirmar");
  });
  it("abre el incidente solo si la confirmación también falla", () => {
    expect(decidirIncidente([c(0, false, { confirmation: true }), c(0, false), c(10, false), c(20, false)], false)).toBe("abrir");
    expect(decidirIncidente([c(0, true, { confirmation: true }), c(0, false), c(10, false), c(20, false)], false)).toBe("nada");
  });
  it("cierra con la primera respuesta correcta y no reabre mientras sigue abierto", () => {
    expect(decidirIncidente([c(0, true), c(10, false)], true)).toBe("cerrar");
    expect(decidirIncidente([c(0, false), c(10, false)], true)).toBe("nada");
  });
  it("una comprobación de confirmación no cuenta en la racha", () => {
    expect(decidirIncidente([c(0, false), c(0, false, { confirmation: true }), c(10, true)], false)).toBe("nada");
  });
});

describe("cálculo de uptime", () => {
  it("porcentaje con un decimal e ignora confirmaciones", () => {
    expect(calcularUptime([c(0, true), c(10, true), c(20, false), c(30, true), c(30, false, { confirmation: true })])).toBe(75);
    expect(calcularUptime([])).toBeNull();
  });
  it("respuesta media solo de las correctas", () => {
    expect(respuestaMedia([c(0, true, { responseMs: 100 }), c(10, true, { responseMs: 300 }), c(20, false)])).toBe(200);
    expect(respuestaMedia([c(0, false)])).toBeNull();
  });
});

describe("rango y cubos", () => {
  it("el inicio del rango se calcula en UTC", () => {
    expect(inicioDeRango("24h", t0).toISOString()).toBe("2026-12-09T12:00:00.000Z");
    expect(inicioDeRango("7d", t0).toISOString()).toBe("2026-12-03T12:00:00.000Z");
    expect(inicioDeRango("90d", t0).toISOString()).toBe("2026-09-11T12:00:00.000Z");
  });
  it("agrupa por hora en 24 h y por día en el resto, en orden y sin huecos", () => {
    const horas = agruparEnCubos([c(0, true), c(10, false)], "24h", t0);
    expect(horas).toHaveLength(25);
    expect(horas.at(-1)).toMatchObject({ desde: "2026-12-10T12:00:00.000Z", total: 1, correctas: 1 });
    expect(horas.at(-2)).toMatchObject({ total: 1, correctas: 0, respuestaMs: null });
    const dias = agruparEnCubos([c(0, true), c(60 * 24, true)], "7d", t0);
    expect(dias.map((d) => d.desde)).toEqual([...dias.map((d) => d.desde)].sort());
    expect(dias.reduce((a, d) => a + d.total, 0)).toBe(2);
  });
});
