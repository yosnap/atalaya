import { pino, type DestinationStream, type Logger, type LoggerOptions } from "pino";
import { getEnv } from "./env";
import { RUTAS_REDACTADAS, crearDepurador } from "./redact";

export type OpcionesLogger = {
  level?: string;
  /** Secretos exactos (p. ej. las claves maestras) que no pueden aparecer en ningún log. */
  secretos?: Iterable<string>;
  /** Destino de la salida; por defecto la salida estándar (logs del contenedor). */
  destino?: DestinationStream;
};

/**
 * Logger JSON estructurado. Redacta cabeceras de autorización y campos
 * sensibles por ruta, y además depura cualquier cadena `atl_…` o secreto
 * conocido aunque aparezca dentro de un texto, un objeto o un error.
 */
export function crearLogger(opciones: OpcionesLogger = {}): Logger {
  const depurar = crearDepurador(opciones.secretos ?? []);

  const config: LoggerOptions = {
    level: opciones.level ?? "info",
    base: { servicio: "atalaya" },
    timestamp: () => `,"time":"${new Date().toISOString()}"`,
    redact: { paths: RUTAS_REDACTADAS, censor: "[REDACTADO]" },
    formatters: {
      level: (etiqueta) => ({ level: etiqueta }),
    },
    hooks: {
      logMethod(argumentos, metodo) {
        const depurados = argumentos.map((arg) => depurar(arg)) as typeof argumentos;
        return metodo.apply(this, depurados);
      },
    },
  };

  return opciones.destino ? pino(config, opciones.destino) : pino(config);
}

let compartido: Logger | undefined;

/** Logger del proceso, configurado con el entorno validado. */
export function getLogger(): Logger {
  if (!compartido) {
    const env = getEnv();
    compartido = crearLogger({
      level: env.LOG_LEVEL,
      secretos: [...env.ATALAYA_MASTER_KEYS.values(), env.BETTER_AUTH_SECRET, ...[env.GOOGLE_PUBLIC_DATA_API_KEY, env.GOOGLE_ADS_DEVELOPER_TOKEN, env.META_APP_SECRET, env.TIKTOK_APP_SECRET, env.RESEND_API_KEY, env.CLAUDE_CODE_OAUTH_TOKEN, env.ANTHROPIC_API_KEY, env.OPENAI_API_KEY].filter((valor): valor is string => Boolean(valor))],
    });
  }
  return compartido;
}
