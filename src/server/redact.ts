/** Texto que sustituye a cualquier secreto en los logs. */
export const REDACTADO = "[REDACTADO]";

/** Clave de API de Atalaya: prefijo `atl_` seguido de caracteres de base64url. */
const PATRON_CLAVE_API = /atl_[A-Za-z0-9_-]+/g;

/**
 * Formatos de token de las plataformas de lectura: `Bearer ...`, access token de Google (`ya29.`),
 * refresh token de Google (`1//`), secreto de cliente OAuth de Google (`GOCSPX-`), JWT (token de
 * Clarity), credencial `Basic` (DataForSEO), clave de API pública de Google (`AIza...` o `key=` en la URL) y token de Cloudflare (prefijos `cfut_`, `cfat_`, `cfk_`, o 40 caracteres tras la
 * palabra `token`).
 */
const PATRONES_TOKEN: RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi,
  // Plataformas de anuncios: tokens en parámetros de URL, cabeceras `developer-token` y `Access-Token`, y el secreto de la app de Meta.
  /(?<=[?&](?:access_token|appsecret_proof|client_secret|refresh_token|fb_exchange_token|input_token|app_secret|secret|auth_code)=)[^&\s"'#]+/gi,
  // Cuerpo JSON del intercambio de TikTok: el secreto de la app viaja en `"secret"`.
  /(?<="secret"\s*:\s*")[^"]+/gi,
  /(?<=\b(?:developer-token|access-token)["'\s:=]{1,6})[A-Za-z0-9_-]{16,}/gi,
  /\bEAA[A-Za-z0-9]{20,}/g,
  /\bBasic\s+[A-Za-z0-9+/]{16,}={0,2}/g,
  /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/g,
  /(?<=[?&]key=)[^&\s"'#]+/gi,
  /\bya29\.[A-Za-z0-9._-]+/g,
  /(?<![A-Za-z0-9])1\/\/[A-Za-z0-9._-]{20,}/g,
  /\bGOCSPX-[A-Za-z0-9_-]+/g,
  /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g,
  /\bcf(?:ut|at|k)_[A-Za-z0-9_-]+/g,
  /(?<=token["'\s:=]{1,6})[A-Za-z0-9_-]{40}(?![A-Za-z0-9_-])/gi,
  // Informes: el token del enlace viaja en la ruta `/informe/<token>`; la cookie de sesión del informe;
  // las claves de Resend (`re_`), de Anthropic (`sk-ant-`) y de OpenAI (`sk-`).
  /(?<=\/informe\/)[A-Za-z0-9_-]{16,}/g,
  /(?<=atalaya_informe=)[^;\s"'&]+/g,
  /\bre_[A-Za-z0-9_]{16,}/g,
  /\bsk-ant-[A-Za-z0-9_-]{8,}/g,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/g,
];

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
  "*.params",
  "err.params",
  "*.clientSecret",
  "*.developerToken",
  "*.appSecret",
  "*.appsecretProof",
  "*.credentials",
  // Informes: el código de acceso y el correo del contacto no se escriben nunca en un log.
  "*.codigo",
  "*.accessCode",
  "*.correo",
  "*.email",
  "*.recipient",
];

const PROFUNDIDAD_MAXIMA = 8;

export type Depurador = (valor: unknown) => unknown;

const MENSAJE_BASE_DE_DATOS = "Fallo de base de datos (consulta, parámetros y detalle omitidos del log)";

/** Campos de un fallo de base de datos que no llevan valores de la consulta. */
const CAMPOS_BASE_DE_DATOS_CONSERVADOS = new Set(["code", "constraint", "table", "schema", "column", "dataType", "severity", "cause"]);

/**
 * Fallo de Drizzle (lleva `query` y `params` y repite ambos en el mensaje) o de PostgreSQL
 * (su mensaje y su `detail` citan los valores, p. ej. «invalid input syntax ... "valor"»).
 */
function esErrorDeBaseDeDatos(error: Error): boolean {
  const campos = error as Error & { params?: unknown; query?: unknown; severity?: unknown; code?: unknown };
  if (campos.params !== undefined || typeof campos.query === "string") return true;
  if (error.message.startsWith("Failed query:")) return true;
  return typeof campos.severity === "string" && typeof campos.code === "string";
}

/**
 * Crea una función que sustituye en cualquier cadena (también dentro de
 * objetos, listas y errores) las claves `atl_…` y los secretos conocidos,
 * como las claves maestras del llavero.
 */
export function crearDepurador(secretos: Iterable<string>): Depurador {
  const conocidos = [...secretos].filter((s) => s.length >= 8).sort((a, b) => b.length - a.length);

  const depurarTexto = (texto: string): string => {
    let salida = texto.replace(PATRON_CLAVE_API, REDACTADO);
    for (const patron of PATRONES_TOKEN) salida = salida.replace(patron, REDACTADO);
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
      const deBaseDeDatos = esErrorDeBaseDeDatos(valor);
      const salida: Record<string, unknown> = { type: valor.name };
      if (deBaseDeDatos) {
        // El mensaje, la consulta y los parámetros pueden llevar los valores de la fila
        // (hashes, tokens, textos cifrados): solo se conserva lo que sirve para diagnosticar.
        salida.message = MENSAJE_BASE_DE_DATOS;
      } else {
        salida.message = depurarTexto(valor.message);
        if (valor.stack) salida.stack = depurarTexto(valor.stack);
      }
      for (const [clave, interno] of Object.entries(valor)) {
        if (deBaseDeDatos && !CAMPOS_BASE_DE_DATOS_CONSERVADOS.has(clave)) continue;
        salida[clave] = depurar(interno, profundidad + 1, vistos);
      }
      // `cause` no es enumerable cuando se pasa por las opciones del constructor.
      if (valor.cause !== undefined && !("cause" in salida)) salida.cause = depurar(valor.cause, profundidad + 1, vistos);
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
