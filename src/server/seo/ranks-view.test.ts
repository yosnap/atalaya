import { describe, expect, it } from "vitest";
import { filtrarYOrdenarRangos } from "../../shared/rangos-ui";
import { construirFilasRangos } from "./ranks-view";
import { valorarActivacion } from "./rangos-compromiso";

const palabra = (id: string, keyword: string, device: string) => ({ id, keyword, locationCode: 2724, languageCode: "es", device, active: true });
const lectura = (keywordId: string, date: string, position: number | null) => ({ keywordId, date, position, url: "https://e.com/", serpFeatures: [] });

describe("filas del rastreador de rangos", () => {
  const filas = construirFilasRangos(
    [palabra("a1", "zapatos", "escritorio"), palabra("a2", "zapatos", "movil"), palabra("b1", "bolsos", "escritorio")],
    [lectura("a1", "2026-12-01", 8), lectura("a1", "2026-12-02", 5), lectura("a2", "2026-12-01", 3), lectura("a2", "2026-12-02", 6)],
  );
  it("una palabra con posiciones en dos dispositivos sale en cada pestaña con su propio historial", () => {
    const escritorio = filtrarYOrdenarRangos(filas, { dispositivo: "escritorio", orden: "palabra", sentido: "asc" });
    const movil = filtrarYOrdenarRangos(filas, { dispositivo: "movil", orden: "palabra", sentido: "asc" });
    expect(escritorio.map((f) => f.keyword)).toEqual(["bolsos", "zapatos"]);
    expect(movil.map((f) => f.keyword)).toEqual(["zapatos"]);
    expect(escritorio.find((f) => f.keyword === "zapatos")).toMatchObject({ posicion: 5, cambio: { tipo: "mejora", delta: 3 }, tendencia: [8, 5], otroDispositivoActivo: true });
    expect(movil[0]).toMatchObject({ posicion: 6, cambio: { tipo: "empeora", delta: -3 }, tendencia: [3, 6] });
  });
  it("la palabra sin segundo dispositivo no lo marca como activo", () => {
    expect(filas.find((f) => f.keyword === "bolsos")?.otroDispositivoActivo).toBe(false);
  });
  it("busca por texto y deja las posiciones nulas al final al ordenar", () => {
    expect(filtrarYOrdenarRangos(filas, { dispositivo: "escritorio", q: "zap", orden: "palabra", sentido: "asc" })).toHaveLength(1);
    const orden = filtrarYOrdenarRangos(filas, { dispositivo: "escritorio", orden: "posicion", sentido: "asc" });
    expect(orden.map((f) => f.keyword)).toEqual(["zapatos", "bolsos"]);
  });
});

describe("activación del segundo dispositivo", () => {
  it("se rechaza si pasa del presupuesto del mes y explica el motivo", () => {
    const r = valorarActivacion({ comprometidoUsd: 39.9, presupuestoUsd: 40, palabrasActivas: 20, diasRestantes: 15 });
    expect(r).toMatchObject({ permitido: false, motivo: "presupuesto" });
  });
  it("se rechaza al llegar al tope de palabras", () => {
    expect(valorarActivacion({ comprometidoUsd: 0, presupuestoUsd: 4000, palabrasActivas: 100, diasRestantes: 2 })).toMatchObject({ permitido: false, motivo: "tope_palabras" });
  });
  it("se permite si cabe", () => {
    expect(valorarActivacion({ comprometidoUsd: 1, presupuestoUsd: 40, palabrasActivas: 5, diasRestantes: 10 }).permitido).toBe(true);
  });
});
