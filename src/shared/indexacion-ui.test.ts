import { describe, expect, it } from "vitest";
import { filtrarIndexacion, type FilaIndexacionUi } from "./indexacion-ui";

const fila = (url: string, estado: FilaIndexacionUi["estado"], palabras: string[] = []): FilaIndexacionUi => ({ url, estado, cobertura: null, palabras, inspeccionadaEn: null });
const filas = [fila("https://e.com/a", "indexada", ["zapatos"]), fila("https://e.com/b", "no-indexada"), fila("https://e.com/c", "pendiente")];

describe("filtro de indexación", () => {
  it("filtra por estado y por texto de URL o palabra clave", () => {
    expect(filtrarIndexacion(filas, { estado: "todas" })).toHaveLength(3);
    expect(filtrarIndexacion(filas, { estado: "no-indexada" }).map((f) => f.url)).toEqual(["https://e.com/b"]);
    expect(filtrarIndexacion(filas, { estado: "todas", q: "ZAPA" }).map((f) => f.url)).toEqual(["https://e.com/a"]);
    expect(filtrarIndexacion(filas, { estado: "indexada", q: "/b" })).toEqual([]);
  });
});
