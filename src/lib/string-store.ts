/**
 * Almacén de un texto sobre `localStorage` o `sessionStorage` listo para `useSyncExternalStore`:
 * el snapshot es el propio texto (estable mientras no cambia) y, si el almacenamiento no está
 * disponible (modo privado, datos bloqueados), guarda en memoria sin romper la pantalla.
 */
export interface StringStore {
  subscribe: (aviso: () => void) => () => void;
  getSnapshot: () => string;
  getServerSnapshot: () => string;
  set: (valor: string) => void;
  clear: () => void;
}

export function createStringStore(obtener: () => Storage | undefined, clave: string): StringStore {
  const oyentes = new Set<() => void>();
  let enMemoria = "";

  const leer = (): string => {
    try {
      return obtener()?.getItem(clave) ?? enMemoria;
    } catch {
      return enMemoria;
    }
  };

  const avisar = () => {
    for (const oyente of oyentes) oyente();
  };

  const escribir = (valor: string | null) => {
    enMemoria = valor ?? "";
    try {
      const almacen = obtener();
      if (almacen) {
        if (valor === null) almacen.removeItem(clave);
        else almacen.setItem(clave, valor);
      }
    } catch {
      // Sin almacenamiento: el valor queda en memoria durante esta visita.
    }
    avisar();
  };

  return {
    subscribe(aviso) {
      oyentes.add(aviso);
      const alCambiarOtraPestana = (evento: StorageEvent) => {
        if (evento.key === clave || evento.key === null) aviso();
      };
      if (typeof window !== "undefined") window.addEventListener("storage", alCambiarOtraPestana);
      return () => {
        oyentes.delete(aviso);
        if (typeof window !== "undefined") window.removeEventListener("storage", alCambiarOtraPestana);
      };
    },
    getSnapshot: leer,
    getServerSnapshot: () => "",
    set: (valor) => escribir(valor),
    clear: () => escribir(null),
  };
}

export const localStore = (): Storage | undefined => (typeof window === "undefined" ? undefined : window.localStorage);
export const sessionStore = (): Storage | undefined => (typeof window === "undefined" ? undefined : window.sessionStorage);
