/**
 * Aritmética decimal exacta para dinero y ratios: cantidades como enteros `bigint` en millonésimas, nunca
 * sumas de `number`. Un cociente sin denominador es `null`, nunca 0.
 */

const ESCALA = 1_000_000n;
const ESCALA_TIPO = 100_000_000n;

/** Cantidad (`number` de la base de datos o texto decimal) a millonésimas. */
export function toMicros(valor: number | string): bigint {
  const texto = typeof valor === "number" ? valor.toFixed(6) : valor.trim();
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(texto);
  if (!m) throw new Error("Cantidad decimal no válida");
  const fraccion = `${m[3] ?? ""}000000`.slice(0, 6);
  const total = BigInt(m[2]!) * ESCALA + BigInt(fraccion);
  return m[1] ? -total : total;
}

/** Millonésimas a `number` (para mostrar o serializar; el cálculo se hace antes, en `bigint`). */
export function fromMicros(micros: bigint): number {
  return Number(micros) / 1e6;
}

/** Tipo de cambio como texto decimal (unidades por 1 EUR) a escala de 1e-8. */
export function parseRate(texto: string): bigint {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(texto.trim());
  if (!m) throw new Error("Tipo de cambio no válido");
  return BigInt(m[1]!) * ESCALA_TIPO + BigInt(`${m[2] ?? ""}00000000`.slice(0, 8));
}

/** Importe en moneda original a euros con el tipo del día (unidades de la moneda por 1 EUR), redondeado al medio. */
export function toEur(micros: bigint, tipo: bigint): bigint {
  return divRound(micros * ESCALA_TIPO, tipo);
}

function divRound(num: bigint, den: bigint): bigint {
  const medio = den / 2n;
  return (num >= 0n ? num + medio : num - medio) / den;
}

/** `num / den` con 6 decimales; `null` si el denominador es cero. */
export function ratio(num: bigint, den: bigint): number | null {
  if (den === 0n) return null;
  return Number(divRound(num * ESCALA, den)) / 1e6;
}
