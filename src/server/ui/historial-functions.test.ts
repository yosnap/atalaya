import { describe, expect, it } from "vitest";
import { construirHistorial } from "./historial-functions";

const DIA = (iso: string) => new Date(`${iso}T08:00:00.000Z`);

const alerta = (id: string, codigo: string, estado: "abierta" | "resuelta", dia: string) => ({
  id,
  code: codigo,
  state: estado,
  createdAt: new Date(`${dia}T08:00:00.000Z`),
  resolvedAt: estado === "resuelta" ? new Date(`${dia}T20:00:00.000Z`) : null,
  fuente: estado === "abierta" ? null : "ga4",
});

const lectura = (id: string, estado: string, dia: string) => ({
  id,
  source: "search_console",
  kind: "diaria",
  status: estado,
  finishedAt: new Date(`${dia}T04:30:00.000Z`),
  createdAt: new Date(`${dia}T04:00:00.000Z`),
  errorCode: estado === "error" ? "cuota_agotada" : null,
});

const SIN_FILTROS = { estado: "todas" as const, desde: null, hasta: null };

describe("construirHistorial", () => {
  it("mezcla alertas y lecturas terminadas del más reciente al más antiguo, con id y tipo propios", () => {
    const eventos = construirHistorial(
      [alerta("a1", "umbral_superado", "abierta", "2026-12-01")],
      [lectura("l1", "completado", "2026-12-03")],
      SIN_FILTROS,
    );
    expect(eventos.map((e) => e.id)).toEqual(["lectura-l1", "alerta-a1"]);
    expect(eventos[0]).toMatchObject({ tipo: "lectura", estado: "correcta", fuente: "search_console" });
    expect(eventos[1]).toMatchObject({ tipo: "alerta", estado: "abierta", titulo: "Un valor ha superado su umbral" });
  });

  it("descarta lecturas que aún no han terminado (pendientes y en curso)", () => {
    const eventos = construirHistorial([], [lectura("l1", "pendiente", "2026-12-01"), lectura("l2", "en_curso", "2026-12-01")], SIN_FILTROS);
    expect(eventos).toHaveLength(0);
  });

  it("las lecturas con error cuentan como «cambio de estado» con su código en el detalle", () => {
    const [evento] = construirHistorial([], [lectura("l1", "error", "2026-12-01")], SIN_FILTROS);
    expect(evento?.estado).toBe("error");
    expect(evento?.detalle).toContain("cuota_agotada");
  });

  it("filtra por estado de alerta sin tocar las lecturas", () => {
    const alertas = [alerta("a1", "umbral_superado", "abierta", "2026-12-01"), alerta("a2", "variacion_sube", "resuelta", "2026-12-02")];
    const lecturas = [lectura("l1", "completado", "2026-12-03")];
    expect(construirHistorial(alertas, lecturas, { ...SIN_FILTROS, estado: "abiertas" }).map((e) => e.id)).toEqual(["lectura-l1", "alerta-a1"]);
    expect(construirHistorial(alertas, lecturas, { ...SIN_FILTROS, estado: "resueltas" }).map((e) => e.id)).toEqual(["lectura-l1", "alerta-a2"]);
  });

  it("aplica el rango de fechas en los extremos del día UTC", () => {
    const alertas = [alerta("a1", "fuente_desfasada", "abierta", "2026-11-30"), alerta("a2", "fuente_desfasada", "abierta", "2026-12-05")];
    const dentro = construirHistorial(alertas, [], { estado: "todas", desde: DIA("2026-12-01"), hasta: DIA("2026-12-05") });
    expect(dentro.map((e) => e.id)).toEqual(["alerta-a2"]);
  });

  it("recorta a 200 eventos", () => {
    const alertas = Array.from({ length: 120 }, (_, i) => alerta(`a${i}`, "fuente_desfasada", "abierta", "2026-12-01"));
    const lecturas = Array.from({ length: 120 }, (_, i) => lectura(`l${i}`, "completado", "2026-12-01"));
    expect(construirHistorial(alertas, lecturas, SIN_FILTROS)).toHaveLength(200);
  });
});