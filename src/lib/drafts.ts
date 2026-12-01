import { useSyncExternalStore } from "react";
import { createStringStore, sessionStore, type StringStore } from "./string-store";

/**
 * Borradores de formulario en `sessionStorage`: sobreviven a una sesión caducada y a la
 * redirección al acceso, y se borran al guardar. Nunca se guardan secretos (la clave de API
 * completa jamás pasa por aquí).
 */
const almacenes = new Map<string, StringStore>();

function almacenDe(nombre: string): StringStore {
  let almacen = almacenes.get(nombre);
  if (!almacen) {
    almacen = createStringStore(sessionStore, `atalaya:borrador:${nombre}`);
    almacenes.set(nombre, almacen);
  }
  return almacen;
}

export function leerBorrador<T extends object>(texto: string, inicial: T): T {
  if (texto === "") return inicial;
  try {
    const crudo: unknown = JSON.parse(texto);
    return typeof crudo === "object" && crudo !== null ? { ...inicial, ...(crudo as Partial<T>) } : inicial;
  } catch {
    return inicial;
  }
}

/** Valor del borrador, función para cambiarlo y función para descartarlo. */
export function useBorrador<T extends object>(nombre: string, inicial: T) {
  const almacen = almacenDe(nombre);
  const texto = useSyncExternalStore(almacen.subscribe, almacen.getSnapshot, almacen.getServerSnapshot);
  const valor = leerBorrador(texto, inicial);
  return {
    valor,
    cambiar: (parcial: Partial<T>) => almacen.set(JSON.stringify({ ...valor, ...parcial })),
    descartar: () => almacen.clear(),
  };
}
