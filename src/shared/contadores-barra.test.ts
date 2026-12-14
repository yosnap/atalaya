import { describe, expect, it } from "vitest";
import { intervaloSondeoRastreo, RASTREO_MAX_VIVO_SEGUNDOS, transicionRastreo, type RastreoBarra } from "./contadores-barra";

const rastreo = (estado: string, edadSegundos = 10, auditId = "a1"): RastreoBarra => ({ auditId, estado, paginas: 0, maximo: 10, edadSegundos });

describe("rastreo en la barra", () => {
  it("solo hay transición desde un rastreo visto en curso, de la misma auditoría", () => {
    expect(transicionRastreo(rastreo("procesando"), rastreo("terminada"))).toBe("terminada");
    expect(transicionRastreo(rastreo("rastreando"), rastreo("fallida"))).toBe("fallida");
    expect(transicionRastreo(rastreo("rastreando"), rastreo("cancelada_por_presupuesto"))).toBe("cancelada_por_presupuesto");
    expect(transicionRastreo(undefined, rastreo("terminada"))).toBeNull();
    expect(transicionRastreo(rastreo("terminada"), rastreo("terminada"))).toBeNull();
    expect(transicionRastreo(rastreo("procesando"), rastreo("procesando"))).toBeNull();
    expect(transicionRastreo(rastreo("procesando", 10, "a1"), rastreo("terminada", 10, "a2"))).toBeNull();
    expect(transicionRastreo(rastreo("procesando"), null)).toBeNull();
  });

  it("el sondeo retrocede y se detiene al pasar el tope o al acabar", () => {
    expect(intervaloSondeoRastreo(rastreo("solicitada", 30))).toBe(5_000);
    expect(intervaloSondeoRastreo(rastreo("rastreando", 600))).toBe(15_000);
    expect(intervaloSondeoRastreo(rastreo("rastreando", 3_600))).toBe(30_000);
    expect(intervaloSondeoRastreo(rastreo("solicitada", RASTREO_MAX_VIVO_SEGUNDOS + 1))).toBe(false);
    expect(intervaloSondeoRastreo(rastreo("terminada"))).toBe(false);
    expect(intervaloSondeoRastreo(null)).toBe(false);
  });
});
