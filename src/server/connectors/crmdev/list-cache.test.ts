import { describe, expect, it, vi } from "vitest";
import type { CrmdevListadoUi } from "../../../shared/ui-contract";
import { createCrmdevListCache } from "./list-cache";

const listado = (n: string): CrmdevListadoUi => ({ clientes: [{ id: n, name: n }], proyectos: [], posiblesMas: false });

describe("caché del listado de CRMDev", () => {
  it("las llamadas simultáneas de un espacio comparten una sola petición", async () => {
    const cache = createCrmdevListCache();
    const cargar = vi.fn(async () => listado("a"));
    await Promise.all([cache.obtener("w1", "v1", cargar), cache.obtener("w1", "v1", cargar), cache.obtener("w1", "v1", cargar)]);
    expect(cargar).toHaveBeenCalledTimes(1);
  });

  it("reutiliza el resultado hasta que caduca y no mezcla espacios", async () => {
    let ahora = 0;
    const cache = createCrmdevListCache(60_000, () => ahora);
    const cargar = vi.fn(async () => listado("a"));
    await cache.obtener("w1", "v1", cargar);
    await cache.obtener("w1", "v1", cargar);
    expect(cargar).toHaveBeenCalledTimes(1);
    await cache.obtener("w2", "v1", cargar);
    expect(cargar).toHaveBeenCalledTimes(2);
    ahora = 61_000;
    await cache.obtener("w1", "v1", cargar);
    expect(cargar).toHaveBeenCalledTimes(3);
  });

  it("no guarda los fallos y la invalidación descarta lo cacheado y lo que estaba en vuelo", async () => {
    const cache = createCrmdevListCache();
    await expect(cache.obtener("w1", "v1", async () => Promise.reject(new Error("caído")))).rejects.toThrow("caído");
    const cargar = vi.fn(async () => listado("b"));
    await cache.obtener("w1", "v1", cargar);
    await cache.obtener("w1", "v1", cargar);
    expect(cargar).toHaveBeenCalledTimes(1);
    cache.invalidar("w1");
    await cache.obtener("w1", "v1", cargar);
    expect(cargar).toHaveBeenCalledTimes(2);

    let soltar!: () => void;
    const lenta = cache.obtener("w3", "v1", () => new Promise<CrmdevListadoUi>((r) => (soltar = () => r(listado("vieja")))));
    cache.invalidar("w3");
    soltar();
    await lenta;
    const nueva = vi.fn(async () => listado("nueva"));
    expect((await cache.obtener("w3", "v1", nueva)).clientes[0]!.id).toBe("nueva");
  });

  it("un cambio de versión de la cuenta, aunque sea fuera del proceso, hace que se pida de nuevo", async () => {
    const cache = createCrmdevListCache();
    const cargar = vi.fn(async () => listado("a"));
    await cache.obtener("w1", "cuenta:1", cargar);
    await cache.obtener("w1", "cuenta:1", cargar);
    expect(cargar).toHaveBeenCalledTimes(1);
    const otra = vi.fn(async () => listado("b"));
    expect((await cache.obtener("w1", "cuenta:2", otra)).clientes[0]!.id).toBe("b");
    expect(otra).toHaveBeenCalledTimes(1);
  });
});
