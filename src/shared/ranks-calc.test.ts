import { describe, expect, it } from "vitest";
import { estimateRanksUsd } from "../server/seo/prices";
import { cambioPosicion, compromisoProyectado, DATAFORSEO_SERP_USD_POR_PALABRA_Y_DIA, descripcionTendencia, diasRestantesDelMes, PUNTOS_TENDENCIA, resumirPosiciones, type LecturaPosicion } from "./ranks-calc";

const lec = (date: string, position: number | null, url: string | null = "https://e.com/a", serpFeatures: string[] = []): LecturaPosicion => ({ date, position, url, serpFeatures });

describe("cambio de posición", () => {
  it("subir de la 8 a la 5 son 3 puestos ganados", () => expect(cambioPosicion(5, 8)).toEqual({ tipo: "mejora", delta: 3 }));
  it("bajar es negativo, igual es cero", () => {
    expect(cambioPosicion(9, 4)).toEqual({ tipo: "empeora", delta: -5 });
    expect(cambioPosicion(4, 4)).toEqual({ tipo: "igual", delta: 0 });
  });
  it("entrar o salir del top 20 no tiene delta", () => {
    expect(cambioPosicion(7, null)).toEqual({ tipo: "entra", delta: null });
    expect(cambioPosicion(null, 7)).toEqual({ tipo: "sale", delta: null });
    expect(cambioPosicion(null, null)).toEqual({ tipo: "sin_datos", delta: null });
  });
});

describe("resumen de posiciones", () => {
  it("toma la última lectura y la previa, con el orden de entrada indiferente", () => {
    const r = resumirPosiciones([lec("2026-12-03", 4), lec("2026-12-01", 9), lec("2026-12-02", 6)]);
    expect(r).toMatchObject({ posicion: 4, anterior: 6, cambio: { tipo: "mejora", delta: 2 }, ultimoAnalizado: "2026-12-03", tendencia: [9, 6, 4] });
  });
  it("la tendencia se corta a las lecturas más recientes y conserva los huecos", () => {
    const largo = Array.from({ length: PUNTOS_TENDENCIA + 5 }, (_, i) => lec(`2026-11-${String(i + 1).padStart(2, "0")}`, i === PUNTOS_TENDENCIA ? null : i + 1));
    const r = resumirPosiciones(largo);
    expect(r.tendencia).toHaveLength(PUNTOS_TENDENCIA);
    expect(r.tendencia).toContain(null);
  });
  it("avisa del cambio de URL que posiciona y distingue SF de AIO", () => {
    const r = resumirPosiciones([lec("2026-12-01", 5, "https://e.com/a", ["featured_snippet"]), lec("2026-12-02", 5, "https://e.com/b", ["ai_overview"])]);
    expect(r).toMatchObject({ urlCambiada: true, url: "https://e.com/b", urlAnterior: "https://e.com/a", tieneAio: true, tieneSf: false });
  });
  it("sin lecturas no hay nada que mostrar", () => {
    expect(resumirPosiciones([])).toMatchObject({ posicion: null, cambio: { tipo: "sin_datos" }, urlCambiada: false, ultimoAnalizado: null });
  });
  it("la descripción de la tendencia sirve de texto alternativo", () => {
    expect(descripcionTendencia([9, null, 4])).toContain("sube");
    expect(descripcionTendencia([null])).toBe("Sin posiciones en los últimos días.");
  });
});

describe("compromiso del mes", () => {
  it("el coste por palabra y día coincide con el estimador de precios", () => expect(DATAFORSEO_SERP_USD_POR_PALABRA_Y_DIA).toBeCloseTo(estimateRanksUsd(1), 9));
  it("cabe si lo proyectado no pasa del presupuesto y no si lo pasa", () => {
    expect(compromisoProyectado({ comprometidoUsd: 10, palabrasTrasActivar: 10, diasRestantes: 10, presupuestoUsd: 40 }).cabe).toBe(true);
    expect(compromisoProyectado({ comprometidoUsd: 39.9, palabrasTrasActivar: 10, diasRestantes: 10, presupuestoUsd: 40 }).cabe).toBe(false);
  });
  it("cuenta los días que quedan del mes incluido hoy", () => {
    expect(diasRestantesDelMes("2026-12-13")).toBe(19);
    expect(diasRestantesDelMes("2026-02-28")).toBe(1);
  });
});
