import { describe, expect, it } from "vitest";
import { busquedaDescripcionGeneral, puntosHistorico, type PuntoHistoricoUi } from "./descripcion-general";

const punto = (id: string, finishedAt: string | null, healthScore: number | null): PuntoHistoricoUi => ({ id, finishedAt, healthScore, paginas: 10, maxPaginas: 100, javascript: false });

describe("puntosHistorico", () => {
  it("agrupa por día de Madrid: un rastreo a las 23:30 UTC cae en el día siguiente", () => {
    expect(puntosHistorico([punto("a", "2026-12-10T23:30:00.000Z", 70)])).toEqual([{ dia: "2026-12-11", valor: 70 }]);
  });

  it("con varios rastreos el mismo día de Madrid deja el último", () => {
    const r = puntosHistorico([punto("a", "2026-12-10T08:00:00.000Z", 60), punto("b", "2026-12-10T10:30:00.000Z", 80), punto("c", "2026-12-09T10:00:00.000Z", 50)]);
    expect(r.filter((p) => p.dia === "2026-12-10")).toEqual([{ dia: "2026-12-10", valor: 80 }]);
    expect(r).toHaveLength(2);
  });

  it("ignora los rastreos sin fecha de fin", () => {
    expect(puntosHistorico([punto("a", null, 10)])).toEqual([]);
  });
});

describe("busquedaDescripcionGeneral", () => {
  it("conserva fuente y rastreo válidos y descarta el resto", () => {
    const id = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
    expect(busquedaDescripcionGeneral({ fuente: "ga4", rastreo: id })).toEqual({ fuente: "ga4", rastreo: id });
    expect(busquedaDescripcionGeneral({ fuente: "nada", rastreo: "no-uuid" })).toEqual({ fuente: undefined, rastreo: undefined });
  });
});
