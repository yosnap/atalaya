import { describe, expect, it } from "vitest";
import { formatearFecha, formatearFechaHora } from "./format";

describe("formato de fechas", () => {
  it("muestra el instante UTC en la zona indicada", () => {
    expect(formatearFechaHora("2026-12-01T08:42:00.000Z", "Europe/Madrid")).toBe("01/12/2026 09:42");
    expect(formatearFechaHora("2026-07-01T08:42:00.000Z", "Europe/Madrid")).toBe("01/07/2026 10:42");
  });

  it("la medianoche se muestra como 00:00", () => {
    expect(formatearFechaHora("2026-11-30T23:00:00.000Z", "Europe/Madrid")).toBe("01/12/2026 00:00");
  });

  it("solo fecha", () => {
    expect(formatearFecha("2026-12-01T08:42:00.000Z", "Europe/Madrid")).toBe("01/12/2026");
  });

  it("un valor que no es fecha se devuelve tal cual", () => {
    expect(formatearFechaHora("no-es-fecha")).toBe("no-es-fecha");
  });
});
