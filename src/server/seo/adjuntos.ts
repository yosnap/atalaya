import { ADJUNTO_BYTES_MAX, ADJUNTO_CARACTERES_MAX, ADJUNTOS_EXTENSIONES, type AdjuntoExtension } from "../../shared/ai-advisor";

/**
 * Validación de los adjuntos de texto del chat (D3 de la fase 9). Es pura: no toca la base de datos, así que se
 * prueba sin entorno. Las reglas son las del plan: extensión, tamaño, caracteres de control, las marcas
 * `<<<`/`>>>` que el contexto usa como delimitador (rechazarlas hace inyectable el bloque), JSON válido y
 * truncado con aviso.
 */

export interface AdjuntoAnalizado {
  nombre: string;
  extension: AdjuntoExtension;
  sizeBytes: number;
  /** Texto extraído, ya validado y truncado: esto es lo único que se guarda y se manda al modelo. */
  contenido: string;
  /** Si pasaba de 12 000 caracteres y se truncó: la interfaz lo avisa. */
  truncado: boolean;
}

export interface ErrorAdjunto {
  code: string;
  message: string;
}

export type ResultadoAdjunto = { ok: true; adjunto: AdjuntoAnalizado } | { ok: false; error: ErrorAdjunto };

const FALLO = (code: string, message: string): { ok: false; error: ErrorAdjunto } => ({ ok: false, error: { code, message } });

/** Extensión permitida a partir del nombre; `null` si no es una de las cuatro. */
export function extensionDe(nombre: string): AdjuntoExtension | null {
  const punto = nombre.lastIndexOf(".");
  if (punto <= 0) return null;
  const extension = nombre.slice(punto + 1).toLowerCase();
  return (ADJUNTOS_EXTENSIONES as readonly string[]).includes(extension) ? (extension as AdjuntoExtension) : null;
}

/** Nombre saneado para guardar y mostrar: sin rutas, sin caracteres de control y sin las marcas reservadas. */
export function nombreSeguro(nombre: string): string {
  const base = nombre.split(/[\\/]/).pop() ?? nombre;
  const limpio = Array.from(base, (c) => {
    const code = c.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) return "";
    return c === "<" || c === ">" ? "" : c;
  })
    .join("")
    .trim()
    .slice(0, 120);
  return limpio || "adjunto";
}

/** Caracteres de control que se rechazan: los invisibles salvo tabulador, salto de línea y retorno. */
function tieneCaracteresControl(texto: string): boolean {
  for (const caracter of texto) {
    const code = caracter.charCodeAt(0);
    if (code < 32 && code !== 9 && code !== 10 && code !== 13) return true;
    if (code === 127) return true;
  }
  return false;
}

/**
 * Analiza un archivo subido. Devuelve el adjunto listo para guardar o el error concreto con el que se avisa al
 * usuario junto al campo (regla 2.6).
 */
export function analizarAdjunto(nombreBruto: string, bytes: Uint8Array): ResultadoAdjunto {
  const extension = extensionDe(nombreBruto);
  if (!extension) return FALLO("extension_no_permitida", "Solo se admiten archivos CSV, TXT, MD y JSON.");
  if (bytes.byteLength === 0) return FALLO("archivo_vacio", "El archivo está vacío.");
  if (bytes.byteLength > ADJUNTO_BYTES_MAX) return FALLO("demasiado_grande", `«${nombreSeguro(nombreBruto)}» supera los 2 MB por archivo.`);

  const texto = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if (tieneCaracteresControl(texto)) return FALLO("caracteres_de_control", `«${nombreSeguro(nombreBruto)}» contiene caracteres de control que no se pueden admitir.`);
  if (texto.includes("<<<") || texto.includes(">>>")) {
    return FALLO("marcas_reservadas", `«${nombreSeguro(nombreBruto)}» contiene las marcas <<< o >>>, reservadas al sistema: quítalas y vuelve a subirlo.`);
  }
  if (extension === "json") {
    try {
      JSON.parse(texto);
    } catch {
      return FALLO("json_invalido", `«${nombreSeguro(nombreBruto)}» no es un JSON válido: revisa el archivo y vuelve a subirlo.`);
    }
  }

  const truncado = texto.length > ADJUNTO_CARACTERES_MAX;
  return {
    ok: true,
    adjunto: {
      nombre: nombreSeguro(nombreBruto),
      extension,
      sizeBytes: bytes.byteLength,
      contenido: texto.slice(0, ADJUNTO_CARACTERES_MAX),
      truncado,
    },
  };
}