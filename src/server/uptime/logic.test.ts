import { describe, expect, it } from "vitest";
import { cubosDeAgregados, decidirIncidente, estadoDeUptime, inicioDeRango, pasoDeRango, resumenDeAgregados, type ComprobacionResumida } from "./logic";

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
  it("una confirmación correcta corta la racha aunque haya tres fallos antes", () => {
    expect(decidirIncidente([c(0, true, { confirmation: true }), c(0, false), c(10, false), c(20, false)], false)).toBe("nada");
    // La confirmación correcta es la más reciente tras tres fallos: las comprobaciones siguientes no heredan la racha.
    expect(decidirIncidente([c(0, false), c(1, true, { confirmation: true }), c(2, false), c(3, false), c(4, false)], false)).toBe("nada");
  });
  it("una comprobación de confirmación no cuenta en la racha", () => {
    expect(decidirIncidente([c(0, false), c(0, false, { confirmation: true }), c(10, true)], false)).toBe("nada");
  });
});

describe("cálculo de uptime desde los agregados de SQL", () => {
  const b = (min: number, total: number, correctas: number, sumaMs = 0, conMs = 0) => ({ bucket: new Date(t0.getTime() - min * 60_000), total, correctas, sumaMs, conMs });
  it("porcentaje con un decimal y respuesta media ponderada por comprobaciones", () => {
    expect(resumenDeAgregados([b(0, 2, 2, 400, 2), b(60, 2, 1, 100, 1)])).toEqual({ uptime: 75, respuestaMs: 167 });
    expect(resumenDeAgregados([])).toEqual({ uptime: null, respuestaMs: null });
    expect(resumenDeAgregados([b(0, 3, 0)])).toEqual({ uptime: 0, respuestaMs: null });
  });
});

describe("estado visible", () => {
  it("no dice «operativa» a secas si la última comprobación falló sin incidente", () => {
    expect(estadoDeUptime(false, { ok: true })).toBe("operativa");
    expect(estadoDeUptime(false, { ok: false })).toBe("operativa_con_fallos");
    expect(estadoDeUptime(true, { ok: false })).toBe("caida");
    expect(estadoDeUptime(true, { ok: true })).toBe("caida");
    expect(estadoDeUptime(false, null)).toBe("sin_datos");
  });
});

describe("rango y cubos", () => {
  it("el inicio del rango se calcula en UTC", () => {
    expect(inicioDeRango("24h", t0).toISOString()).toBe("2026-12-09T12:00:00.000Z");
    expect(inicioDeRango("7d", t0).toISOString()).toBe("2026-12-03T12:00:00.000Z");
    expect(inicioDeRango("90d", t0).toISOString()).toBe("2026-09-11T12:00:00.000Z");
  });
  it("agrupa por hora en 24 h y 7 d y por día en 30 d y 90 d, en orden y sin huecos", () => {
    const hora = (min: number, total: number, correctas: number) => ({ bucket: new Date(Math.floor((t0.getTime() - min * 60_000) / 3_600_000) * 3_600_000), total, correctas, sumaMs: correctas * 200, conMs: correctas });
    const horas = cubosDeAgregados([hora(0, 1, 1), hora(70, 1, 0)], "24h", t0);
    expect(horas).toHaveLength(25);
    expect(horas.at(-1)).toMatchObject({ desde: "2026-12-10T12:00:00.000Z", total: 1, correctas: 1, respuestaMs: 200 });
    expect(horas.at(-3)).toMatchObject({ total: 1, correctas: 0, respuestaMs: null });
    expect(cubosDeAgregados([], "7d", t0)).toHaveLength(7 * 24 + 1);
    expect(cubosDeAgregados([], "30d", t0)).toHaveLength(31);
    expect(cubosDeAgregados([], "90d", t0)).toHaveLength(91);
    expect(pasoDeRango("7d")).toBe("hour");
    expect(pasoDeRango("30d")).toBe("day");
    const dias = cubosDeAgregados([], "30d", t0).map((d) => d.desde);
    expect(dias).toEqual([...dias].sort());
  });
});
