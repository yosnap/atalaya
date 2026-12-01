import { useSyncExternalStore } from "react";
import { createStringStore, localStore } from "./string-store";

/**
 * Estado de «visto» de las webs. Una web está sin ver cuando cambió después del momento de
 * referencia y no se ha marcado como vista en esa versión. La referencia se fija al primer
 * listado: la última modificación que ya existía entonces, o el origen de los tiempos si no había webs.
 */
export interface EstadoVisto {
  /** Instante ISO de referencia; `null` mientras no se ha fijado. */
  baseline: string | null;
  /** Para cada web, la versión (`updatedAt`) que ya se vio. */
  vistas: Record<string, string>;
}

export const ESTADO_INICIAL: EstadoVisto = { baseline: null, vistas: {} };
export const CLAVE_VISTO = "atalaya:webs-vistas";

interface WebConCambio {
  id: string;
  updatedAt: string;
}

export function parseEstado(texto: string): EstadoVisto {
  if (texto === "") return ESTADO_INICIAL;
  try {
    const crudo: unknown = JSON.parse(texto);
    if (typeof crudo !== "object" || crudo === null) return ESTADO_INICIAL;
    const { baseline, vistas } = crudo as { baseline?: unknown; vistas?: unknown };
    const vistasValidas: Record<string, string> = {};
    if (typeof vistas === "object" && vistas !== null) {
      for (const [id, version] of Object.entries(vistas)) if (typeof version === "string") vistasValidas[id] = version;
    }
    return { baseline: typeof baseline === "string" ? baseline : null, vistas: vistasValidas };
  } catch {
    return ESTADO_INICIAL;
  }
}

export const serializarEstado = (estado: EstadoVisto): string => JSON.stringify(estado);

/** Fija la referencia si aún no existe. No altera un estado que ya la tiene. */
export function conReferencia(estado: EstadoVisto, webs: readonly WebConCambio[]): EstadoVisto {
  if (estado.baseline !== null) return estado;
  const ultima = webs.reduce<string>((max, web) => (web.updatedAt > max ? web.updatedAt : max), "");
  return { ...estado, baseline: ultima === "" ? new Date(0).toISOString() : ultima };
}

export function estaSinVer(estado: EstadoVisto, web: WebConCambio): boolean {
  if (estado.baseline === null) return false;
  if (web.updatedAt <= estado.baseline) return false;
  const vista = estado.vistas[web.id];
  return vista === undefined || vista < web.updatedAt;
}

export function marcarVista(estado: EstadoVisto, web: WebConCambio): EstadoVisto {
  return { ...estado, vistas: { ...estado.vistas, [web.id]: web.updatedAt } };
}

export function marcarTodasVistas(estado: EstadoVisto, webs: readonly WebConCambio[]): EstadoVisto {
  const vistas = { ...estado.vistas };
  for (const web of webs) vistas[web.id] = web.updatedAt;
  return { ...estado, vistas };
}

const almacen = createStringStore(localStore, CLAVE_VISTO);

/** Acciones sobre el estado guardado. Cada una lee el valor actual para no pisar cambios de otra pestaña. */
export const vistoActions = {
  asegurarReferencia(webs: readonly WebConCambio[]) {
    const actual = parseEstado(almacen.getSnapshot());
    if (actual.baseline === null) almacen.set(serializarEstado(conReferencia(actual, webs)));
  },
  marcar(web: WebConCambio) {
    almacen.set(serializarEstado(marcarVista(parseEstado(almacen.getSnapshot()), web)));
  },
  marcarTodas(webs: readonly WebConCambio[]) {
    almacen.set(serializarEstado(marcarTodasVistas(parseEstado(almacen.getSnapshot()), webs)));
  },
};

/** Texto crudo guardado; se interpreta con `parseEstado` fuera del hook para no crear objetos nuevos en cada lectura. */
export function useVistoCrudo(): string {
  return useSyncExternalStore(almacen.subscribe, almacen.getSnapshot, almacen.getServerSnapshot);
}
