/** Texto que sustituye a cualquier secreto en los logs. */
export const REDACTADO = "[REDACTADO]";

/** Clave de API de Atalaya: prefijo `atl_` seguido de caracteres de base64url. */
const PATRON_CLAVE_API = /atl_[A-Za-z0-9_-]+/g;

/** Cabeceras y campos cuyo valor nunca se escribe en un log. */
export const RUTAS_REDACTADAS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'req.headers["x-api-key"]',
  'res.headers["set-cookie"]',
  "headers.authorization",
  "headers.cookie",
  'headers["x-api-key"]',
  'headers["set-cookie"]',
  "*.authorization",
  "*.cookie",
  "*.password",
  "*.newPassword",
  "*.token",
  "*.accessToken",
  "*.refreshToken",
  "*.idToken",
  "*.apiKey",
  "*.secret",
  "*.clientSecret",
  "*.credentials",
];

const PROFUNDIDAD_MAXIMA = 8;

export type Depurador = (valor: unknown) => unknown;

/**
 * Crea una función que sustituye en cualquier cadena (también dentro de
 * objetos, listas y errores) las claves `atl_…` y los secretos conocidos,
 * como las claves maestras del llavero.
 */
export function crearDepurador(secretos: Iterable<string>): Depurador {
  const conocidos = [...secretos].filter((s) => s.length >= 8).sort((a, b) => b.length - a.length);

  const depurarTexto = (texto: string): string => {
    let salida = texto.replace(PATRON_CLAVE_API, REDACTADO);
    for (const secreto of conocidos) {
      if (salida.includes(secreto)) salida = salida.split(secreto).join(REDACTADO);
    }
    return salida;
  };

  const depurar = (valor: unknown, profundidad: number, vistos: WeakSet<object>): unknown => {
    if (typeof valor === "string") return depurarTexto(valor);
    if (valor === null || typeof valor !== "object") return valor;
    if (profundidad >= PROFUNDIDAD_MAXIMA) return REDACTADO;
    if (vistos.has(valor)) return "[Circular]";
    vistos.add(valor);

    if (Array.isArray(valor)) return valor.map((el) => depurar(el, profundidad + 1, vistos));

    if (valor instanceof Error) {
      const salida: Record<string, unknown> = {
        type: valor.name,
        message: depurarTexto(valor.message),
      };
      if (valor.stack) salida.stack = depurarTexto(valor.stack);
      for (const [clave, interno] of Object.entries(valor)) {
        salida[clave] = depurar(interno, profundidad + 1, vistos);
      }
      return salida;
    }

    if (valor instanceof Date || Buffer.isBuffer(valor)) return valor;

    const salida: Record<string, unknown> = {};
    for (const [clave, interno] of Object.entries(valor)) {
      salida[depurarTexto(clave)] = depurar(interno, profundidad + 1, vistos);
    }
    return salida;
  };

  return (valor) => depurar(valor, 0, new WeakSet());
}
