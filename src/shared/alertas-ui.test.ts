import { describe, expect, it } from "vitest";
import { busquedaAlertasSchema, busquedaEtiquetasSchema } from "./alertas-ui";

describe("parámetros de búsqueda de etiquetas y alertas", () => {
  it("acepta los valores válidos", () => {
    expect(busquedaEtiquetasSchema.parse({ pestana: "comprobador" })).toEqual({ pestana: "comprobador" });
    expect(busquedaAlertasSchema.parse({ estado: "todas" })).toEqual({ estado: "todas" });
  });

  it("un valor inválido o ausente cae al valor por defecto sin error", () => {
    expect(busquedaEtiquetasSchema.parse({ pestana: "2" })).toEqual({ pestana: undefined });
    expect(busquedaEtiquetasSchema.parse({})).toEqual({});
    expect(busquedaAlertasSchema.parse({ estado: "basura" })).toEqual({ estado: undefined });
    expect(busquedaAlertasSchema.parse({ estado: 3 })).toEqual({ estado: undefined });
  });
});
