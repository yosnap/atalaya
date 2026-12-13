import { describe, expect, it } from "vitest";
import { busquedaRastreadorSchema } from "./rastreador-busqueda";

describe("busquedaRastreadorSchema", () => {
  it("los valores inválidos caen a los de por defecto", () => {
    expect(busquedaRastreadorSchema.parse({ filtro: "inventado", orden: "x", sentido: "y", pagina: "-3", detalle: "no-uuid", q: 7 })).toEqual({ filtro: "todas", q: "", orden: "posicion", sentido: "asc", pagina: 1, detalle: undefined, consultas: undefined });
  });
  it("conserva lo válido", () => {
    const d = "0b0d3a38-6a8f-4b9f-a0b1-2f7c1f0e1c11";
    expect(busquedaRastreadorSchema.parse({ filtro: "errores-cliente-4xx", q: " blog ", orden: "tiempo", sentido: "desc", pagina: "3", detalle: d })).toMatchObject({ filtro: "errores-cliente-4xx", q: "blog", orden: "tiempo", sentido: "desc", pagina: 3, detalle: d });
  });
});
