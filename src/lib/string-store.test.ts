import { describe, expect, it, vi } from "vitest";
import { createStringStore } from "./string-store";

function almacenFalso(): Storage {
  const datos = new Map<string, string>();
  return {
    get length() {
      return datos.size;
    },
    clear: () => datos.clear(),
    getItem: (clave) => datos.get(clave) ?? null,
    key: (indice) => [...datos.keys()][indice] ?? null,
    removeItem: (clave) => void datos.delete(clave),
    setItem: (clave, valor) => void datos.set(clave, valor),
  };
}

describe("almacén de texto", () => {
  it("guarda, lee y avisa a los suscriptores", () => {
    const almacen = almacenFalso();
    const store = createStringStore(() => almacen, "k");
    const aviso = vi.fn();
    const baja = store.subscribe(aviso);

    store.set("uno");
    expect(store.getSnapshot()).toBe("uno");
    expect(almacen.getItem("k")).toBe("uno");
    expect(aviso).toHaveBeenCalledTimes(1);

    store.clear();
    expect(store.getSnapshot()).toBe("");
    expect(almacen.getItem("k")).toBeNull();
    expect(aviso).toHaveBeenCalledTimes(2);

    baja();
    store.set("dos");
    expect(aviso).toHaveBeenCalledTimes(2);
  });

  it("devuelve el mismo texto mientras no cambia (snapshot estable)", () => {
    const store = createStringStore(() => almacenFalso(), "k");
    store.set("estable");
    expect(store.getSnapshot()).toBe(store.getSnapshot());
  });

  it("si el almacenamiento falla, sigue funcionando en memoria", () => {
    const roto = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
      removeItem: () => {
        throw new Error("bloqueado");
      },
    } as unknown as Storage;
    const store = createStringStore(() => roto, "k");
    store.set("en memoria");
    expect(store.getSnapshot()).toBe("en memoria");
    store.clear();
    expect(store.getSnapshot()).toBe("");
  });

  it("sin almacenamiento (servidor) usa la memoria y el snapshot de servidor vacío", () => {
    const store = createStringStore(() => undefined, "k");
    store.set("x");
    expect(store.getSnapshot()).toBe("x");
    expect(store.getServerSnapshot()).toBe("");
  });
});
