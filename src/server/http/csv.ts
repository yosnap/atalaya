/**
 * Exportación a CSV reutilizable: separador `;` (Excel en español), UTF-8 con BOM y descarga en streaming.
 * Todo texto que viene de fuera (palabras, URL, títulos, anclas, alt) es dato no fiable y se neutraliza
 * contra la inyección de fórmulas al abrirlo en una hoja de cálculo.
 */
export const CSV_SEPARADOR = ";";
export const CSV_FILAS_MAX = 50_000;
const BOM = "﻿";
/** Inicio de fórmula, también tras espacios o saltos de línea iniciales (algunas hojas los ignoran al interpretar la celda). */
const PELIGROSOS = /^(?:[\t\r]|\s*[=+\-@])/;

/** Una celda de texto: neutraliza el inicio de fórmula con una comilla simple y escapa comillas y saltos de línea. */
export function celdaTexto(valor: string | null | undefined): string {
  if (valor === null || valor === undefined || valor === "") return "";
  const neutro = PELIGROSOS.test(valor) ? `'${valor}` : valor;
  return /[";\r\n]/.test(neutro) ? `"${neutro.replace(/"/g, '""')}"` : neutro;
}

/** Una celda numérica tipada: los negativos son legítimos y no se tocan. */
export function celdaNumero(valor: number | null | undefined): string {
  return typeof valor === "number" && Number.isFinite(valor) ? String(valor).replace(".", ",") : "";
}

export type CeldaCsv = { texto: string } | { numero: number | null | undefined };
export const texto = (valor: string | null | undefined): CeldaCsv => ({ texto: valor ?? "" });
export const numero = (valor: number | null | undefined): CeldaCsv => ({ numero: valor });

export function lineaCsv(celdas: readonly CeldaCsv[]): string {
  return celdas.map((c) => ("texto" in c ? celdaTexto(c.texto) : celdaNumero(c.numero))).join(CSV_SEPARADOR);
}

/** Cuerpo CSV en streaming: BOM, cabecera y hasta `CSV_FILAS_MAX` filas; avisa si se ha recortado. */
export function csvEnStreaming(cabecera: readonly string[], filas: Iterable<readonly CeldaCsv[]>, opciones: { onRecortado?: () => void } = {}): ReadableStream<Uint8Array> {
  const codificador = new TextEncoder();
  const iterador = filas[Symbol.iterator]();
  let enviadas = 0;
  let inicio = true;
  return new ReadableStream<Uint8Array>({
    pull(controlador) {
      if (inicio) {
        inicio = false;
        controlador.enqueue(codificador.encode(`${BOM}${lineaCsv(cabecera.map((c) => texto(c)))}\r\n`));
        return;
      }
      const siguiente = iterador.next();
      if (siguiente.done) {
        controlador.close();
        return;
      }
      if (enviadas >= CSV_FILAS_MAX) {
        opciones.onRecortado?.();
        controlador.close();
        return;
      }
      enviadas += 1;
      controlador.enqueue(codificador.encode(`${lineaCsv(siguiente.value)}\r\n`));
    },
  });
}

/**
 * Variante asíncrona y por lotes: no mantiene en memoria más que un lote. El iterable asíncrono lee de la base de datos;
 * si falla a mitad, el flujo se aborta (el cliente ve una descarga incompleta, no un CSV que parece entero).
 */
export function csvEnStreamingAsync(cabecera: readonly string[], filas: AsyncIterable<readonly CeldaCsv[]>, opciones: { onRecortado?: () => void; onError?: (error: unknown) => void } = {}): ReadableStream<Uint8Array> {
  const codificador = new TextEncoder();
  const iterador = filas[Symbol.asyncIterator]();
  let enviadas = 0;
  let inicio = true;
  return new ReadableStream<Uint8Array>({
    async pull(controlador) {
      if (inicio) {
        inicio = false;
        controlador.enqueue(codificador.encode(`${BOM}${lineaCsv(cabecera.map((c) => texto(c)))}\r\n`));
        return;
      }
      try {
        const siguiente = await iterador.next();
        if (siguiente.done) {
          controlador.close();
          return;
        }
        if (enviadas >= CSV_FILAS_MAX) {
          opciones.onRecortado?.();
          await iterador.return?.();
          controlador.close();
          return;
        }
        enviadas += 1;
        controlador.enqueue(codificador.encode(`${lineaCsv(siguiente.value)}\r\n`));
      } catch (error) {
        opciones.onError?.(error);
        controlador.error(error);
      }
    },
    async cancel() {
      await iterador.return?.();
    },
  });
}

export const CSV_CABECERAS = { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } as const;
