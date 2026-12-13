/** Tipo de cambio por defecto: euros por dólar. Aproximado y fijo; se ajusta por espacio en Ajustes. */
export const TIPO_CAMBIO_POR_DEFECTO = 0.92;

/** Importes por debajo de este umbral (USD) se enseñan con 4 decimales: son costes por operación. */
const UMBRAL_PRECISION_USD = 0.1;

const f2 = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f4 = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 4, maximumFractionDigits: 4 });

function numero(valor: number): string {
  const abs = Math.abs(valor);
  return abs > 0 && abs < UMBRAL_PRECISION_USD ? f4.format(valor) : f2.format(valor);
}

export interface CosteFormateado {
  usd: string;
  eur: string;
  /** `4,00 USD (≈ 3,68 €)`. */
  texto: string;
}

/** Importe en dólares y su equivalente aproximado en euros con el tipo fijo del espacio. */
export function formatearCoste(usd: number, tasa: number = TIPO_CAMBIO_POR_DEFECTO): CosteFormateado {
  const dolares = `${numero(usd)} USD`;
  const euros = `≈ ${numero(usd * tasa)} €`;
  return { usd: dolares, eur: euros, texto: `${dolares} (${euros})` };
}
