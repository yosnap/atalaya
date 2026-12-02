/** Formato de cifras de campañas en es-ES. Un valor sin denominador o sin tipo de cambio es `null`: nunca 0. */

const SIN_DATO = "Sin dato";

const numero = (valor: number, min: number, max: number): string => new Intl.NumberFormat("es-ES", { minimumFractionDigits: min, maximumFractionDigits: max }).format(valor);

export const formatearEntero = (valor: number | null): string => (valor === null ? SIN_DATO : numero(valor, 0, 0));
export const formatearDecimal = (valor: number | null): string => (valor === null ? SIN_DATO : numero(valor, 2, 2));
export const formatearPorcentaje = (valor: number | null): string => (valor === null ? SIN_DATO : `${numero(valor, 2, 2)} %`);
export const formatearRoas = (valor: number | null): string => (valor === null ? SIN_DATO : `${numero(valor, 2, 2)}×`);

/** Importe con su moneda ISO. `sinConvertir` marca el euro que no se ha podido calcular. */
export function formatearDinero(valor: number | null, moneda: string, sinConvertir = false): string {
  if (valor === null) return sinConvertir ? "Sin convertir" : SIN_DATO;
  try {
    return new Intl.NumberFormat("es-ES", { style: "currency", currency: moneda }).format(valor);
  } catch {
    return `${numero(valor, 2, 2)} ${moneda}`;
  }
}

export const formatearEuros = (valor: number | null, sinConvertir = false): string => formatearDinero(valor, "EUR", sinConvertir);
