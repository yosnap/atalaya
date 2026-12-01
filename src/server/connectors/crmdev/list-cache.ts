import type { CrmdevListadoUi } from "../../../shared/ui-contract";

/** Tiempo que se reutiliza el listado de CRMDev de un espacio. */
export const CRMDEV_LIST_TTL_MS = 60_000;

interface Entrada {
  /** Petición en vuelo: las llamadas simultáneas del espacio esperan a esta misma. */
  enVuelo?: Promise<CrmdevListadoUi>;
  valor?: CrmdevListadoUi;
  caducaEn: number;
  /** Sube con cada invalidación: un resultado de una generación anterior no se guarda. */
  generacion: number;
}

/**
 * Caché breve en memoria del listado de CRMDev, por espacio: como mucho una petición en vuelo por espacio y
 * resultado reutilizable unos segundos. Solo guarda aciertos; un fallo no se cachea. Se invalida al guardar
 * o apagar la cuenta. Vive en el proceso web (un solo contenedor), no se comparte.
 */
export function createCrmdevListCache(ttlMs = CRMDEV_LIST_TTL_MS, reloj: () => number = Date.now) {
  const entradas = new Map<string, Entrada>();
  const entradaDe = (espacio: string): Entrada => {
    let e = entradas.get(espacio);
    if (!e) {
      e = { caducaEn: 0, generacion: 0 };
      entradas.set(espacio, e);
    }
    return e;
  };

  return {
    obtener(espacio: string, cargar: () => Promise<CrmdevListadoUi>): Promise<CrmdevListadoUi> {
      const e = entradaDe(espacio);
      if (e.valor && reloj() < e.caducaEn) return Promise.resolve(e.valor);
      if (e.enVuelo) return e.enVuelo;
      const generacion = e.generacion;
      const peticion = cargar()
        .then((valor) => {
          if (e.generacion === generacion) {
            e.valor = valor;
            e.caducaEn = reloj() + ttlMs;
          }
          return valor;
        })
        .finally(() => {
          if (e.enVuelo === peticion) e.enVuelo = undefined;
        });
      e.enVuelo = peticion;
      return peticion;
    },
    invalidar(espacio: string): void {
      const e = entradas.get(espacio);
      if (!e) return;
      e.generacion += 1;
      e.valor = undefined;
      e.caducaEn = 0;
      e.enVuelo = undefined;
    },
  };
}

export const crmdevListCache = createCrmdevListCache();
