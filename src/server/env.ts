import { z } from "zod";

/** Puerto fijo del proyecto para la web, la API REST y el MCP. */
export const PUERTO_WEB = 3060;

const csv = (valor: string | undefined) =>
  (valor ?? "")
    .split(",")
    .map((parte) => parte.trim())
    .filter((parte) => parte.length > 0);

/** Llavero de claves maestras: `version:base64` separado por comas; cada clave son 32 bytes. */
const llaveroSchema = z
  .string()
  .transform((valor, ctx) => {
    const claves = new Map<number, string>();
    for (const parte of csv(valor)) {
      const [version, base64, ...resto] = parte.split(":");
      const numero = Number(version);
      if (!version || !base64 || resto.length > 0 || !Number.isInteger(numero) || numero < 1) {
        ctx.addIssue({
          code: "custom",
          message: "cada entrada debe tener el formato <version>:<clave en base64>, con versión entera mayor que 0",
        });
        return z.NEVER;
      }
      if (claves.has(numero)) {
        ctx.addIssue({ code: "custom", message: `la versión ${numero} está repetida` });
        return z.NEVER;
      }
      if (Buffer.from(base64, "base64").length !== 32) {
        ctx.addIssue({
          code: "custom",
          message: `la clave de la versión ${numero} debe tener 32 bytes en base64`,
        });
        return z.NEVER;
      }
      claves.set(numero, base64);
    }
    if (claves.size === 0) {
      ctx.addIssue({ code: "custom", message: "debe contener al menos una clave" });
      return z.NEVER;
    }
    return claves;
  });

const listaOrigenes = z.string().transform((valor, ctx) => {
  const origenes: string[] = [];
  for (const parte of csv(valor)) {
    try {
      origenes.push(new URL(parte).origin);
    } catch {
      ctx.addIssue({ code: "custom", message: "cada origen debe ser una URL absoluta" });
      return z.NEVER;
    }
  }
  return origenes;
});

const listaProxies = z.string().transform(csv);

/** Interruptor: `true`/`false` (también `1`/`0`, `si`/`no`, `on`/`off`). */
const interruptor = z
  .string()
  .transform((valor) => valor.trim().toLowerCase())
  .pipe(z.enum(["true", "false", "1", "0", "si", "no", "on", "off"], { error: "debe ser true o false" }))
  .transform((valor) => ["true", "1", "si", "on"].includes(valor));

const urlPostgres = z
  .string()
  .regex(/^postgres(ql)?:\/\//, "debe empezar por postgres:// o postgresql://");

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    DATABASE_URL: z
      .string()
      .regex(/^postgres(ql)?:\/\//, "debe empezar por postgres:// o postgresql://"),
    // Conexión del trabajador (rol con permisos mínimos); solo la exige el proceso trabajador.
    DATABASE_WORKER_URL: urlPostgres.optional(),
    // Conexión del propietario del esquema; solo la usan los scripts de migración y re-cifrado.
    DATABASE_OWNER_URL: urlPostgres.optional(),
    BETTER_AUTH_SECRET: z.string().min(32, "debe tener al menos 32 caracteres"),
    BETTER_AUTH_URL: z.url(),
    ATALAYA_ADMIN_EMAIL: z.email(),
    ATALAYA_MASTER_KEYS: llaveroSchema,
    ATALAYA_MASTER_KEY_ACTIVE: z.coerce.number().int().min(1),
    ATALAYA_TRUSTED_ORIGINS: listaOrigenes.default([]),
    ATALAYA_TRUSTED_PROXIES: listaProxies.default([]),
    // Comprobador de etiquetas con navegador sin interfaz en el trabajador; activo por defecto.
    ATALAYA_BROWSER_CHECK: interruptor.default(true),
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
    // Cliente OAuth de solo lectura de analíticas (GA4, GTM, Search Console); distinto del del acceso.
    GOOGLE_READ_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_READ_CLIENT_SECRET: z.string().min(1).optional(),
    // Clave de API para los datos públicos de Google (CrUX y PageSpeed). Opcional: sin ella, esas dos fuentes quedan desactivadas.
    GOOGLE_PUBLIC_DATA_API_KEY: z.string().min(1).optional(),
    // Plataformas de anuncios (módulo campañas). Sin las variables de una plataforma, esa plataforma queda desactivada.
    GOOGLE_ADS_DEVELOPER_TOKEN: z.string().min(1).optional(),
    GOOGLE_ADS_LOGIN_CUSTOMER_ID: z
      .string()
      .transform((valor) => valor.replace(/-/g, ""))
      .pipe(z.string().regex(/^\d{10}$/, "debe tener 10 dígitos (se admiten guiones)"))
      .optional(),
    META_APP_ID: z.string().min(1).optional(),
    META_APP_SECRET: z.string().min(1).optional(),
    TIKTOK_APP_ID: z.string().min(1).optional(),
    TIKTOK_APP_SECRET: z.string().min(1).optional(),
    // Correo saliente de los informes (Resend). Sin clave de la cuenta ni del entorno, el envío queda desactivado.
    RESEND_API_KEY: z.string().min(1).optional(),
    RESEND_FROM: z.string().min(3).max(320).optional(),
    // Solo desarrollo: todo el correo saliente se desvía a esta dirección. Evita enviar un informe a un cliente real
    // desde una máquina de desarrollo y permite probar Resend sin dominio verificado.
    // Una cadena vacía cuenta como «no definida»: así las pruebas pueden neutralizarla aunque el `.env` la tenga.
    MAIL_TO_OVERRIDE: z.preprocess((v) => (v === "" ? undefined : v), z.email().optional()),
    // Transporte del correo saliente. `mailpit` solo en desarrollo y pruebas (se rechaza en producción).
    MAIL_TRANSPORT: z.enum(["resend", "mailpit"]).default("resend"),
    MAILPIT_URL: z.url().default("http://localhost:8460"),
    // Resumen por IA de los informes. Por defecto, la suscripción de Claude (`CLAUDE_CODE_OAUTH_TOKEN`); sin credenciales del
    // proveedor elegido, el resumen queda apagado y el informe sale sin él.
    AI_PROVIDER: z.enum(["claude-agent-sdk", "anthropic", "openai"]).default("claude-agent-sdk"),
    AI_MODEL: z.string().min(1).max(120).default("claude-sonnet-5-5"),
    CLAUDE_CODE_OAUTH_TOKEN: z.string().min(1).optional(),
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    OPENAI_API_KEY: z.string().min(1).optional(),
    OPENAI_BASE_URL: z.url().optional(),
  })
  .superRefine((env, ctx) => {
    if (!env.ATALAYA_MASTER_KEYS.has(env.ATALAYA_MASTER_KEY_ACTIVE)) {
      ctx.addIssue({
        code: "custom",
        path: ["ATALAYA_MASTER_KEY_ACTIVE"],
        message: "la versión activa no existe en ATALAYA_MASTER_KEYS",
      });
    }
    if (Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: [env.GOOGLE_CLIENT_ID ? "GOOGLE_CLIENT_SECRET" : "GOOGLE_CLIENT_ID"],
        message: "GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET se definen juntas o ninguna",
      });
    }
    if (Boolean(env.GOOGLE_READ_CLIENT_ID) !== Boolean(env.GOOGLE_READ_CLIENT_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: [env.GOOGLE_READ_CLIENT_ID ? "GOOGLE_READ_CLIENT_SECRET" : "GOOGLE_READ_CLIENT_ID"],
        message: "GOOGLE_READ_CLIENT_ID y GOOGLE_READ_CLIENT_SECRET se definen juntas o ninguna",
      });
    }
    if (env.MAIL_TO_OVERRIDE && env.NODE_ENV === "production") {
      ctx.addIssue({ code: "custom", path: ["MAIL_TO_OVERRIDE"], message: "MAIL_TO_OVERRIDE es solo para desarrollo: en producción el correo va al contacto del cliente" });
    }
    if (env.MAIL_TRANSPORT === "mailpit" && env.NODE_ENV === "production") {
      ctx.addIssue({ code: "custom", path: ["MAIL_TRANSPORT"], message: "mailpit es solo para desarrollo y no se admite en producción; usa resend" });
    }
    for (const [id, secreto, nombre] of [
      ["META_APP_ID", "META_APP_SECRET", "META"],
      ["TIKTOK_APP_ID", "TIKTOK_APP_SECRET", "TIKTOK"],
    ] as const) {
      if (Boolean(env[id]) !== Boolean(env[secreto])) {
        ctx.addIssue({ code: "custom", path: [env[id] ? secreto : id], message: `${nombre}_APP_ID y ${nombre}_APP_SECRET se definen juntas o ninguna` });
      }
    }
  })
  .transform((env) => ({
    ...env,
    ATALAYA_ADMIN_EMAIL: env.ATALAYA_ADMIN_EMAIL.toLowerCase(),
    ATALAYA_TRUSTED_ORIGINS:
      env.ATALAYA_TRUSTED_ORIGINS.length > 0
        ? env.ATALAYA_TRUSTED_ORIGINS
        : [new URL(env.BETTER_AUTH_URL).origin],
  }));

export type Env = z.infer<typeof envSchema>;

/** Error de configuración: el mensaje nombra las variables, nunca sus valores. */
export class EntornoInvalidoError extends Error {
  readonly variables: string[];

  constructor(problemas: { variable: string; motivo: string }[]) {
    const detalle = problemas.map((p) => `${p.variable} (${p.motivo})`).join("; ");
    super(`Configuración de entorno inválida: ${detalle}`);
    this.name = "EntornoInvalidoError";
    this.variables = problemas.map((p) => p.variable);
  }
}

/**
 * Valida las variables de entorno. Las cadenas vacías cuentan como ausentes.
 * Zod no incluye el valor recibido en sus incidencias; aun así solo se
 * reenvían el nombre de la variable y el motivo.
 */
export function loadEnv(fuente: Record<string, string | undefined> = process.env): Env {
  const bruto: Record<string, string> = {};
  for (const [clave, valor] of Object.entries(fuente)) {
    if (valor !== undefined && valor !== "") bruto[clave] = valor;
  }

  const resultado = envSchema.safeParse(bruto);
  if (resultado.success) return resultado.data;

  const problemas = resultado.error.issues.map((incidencia) => {
    const variable = String(incidencia.path[0] ?? "entorno");
    const falta =
      incidencia.code === "invalid_type" && !(variable in bruto);
    return { variable, motivo: falta ? "obligatoria y sin definir" : incidencia.message };
  });
  throw new EntornoInvalidoError(problemas);
}

let cache: Env | undefined;

/** Configuración validada del proceso; falla al primer uso si el entorno es inválido. */
export function getEnv(): Env {
  cache ??= loadEnv();
  return cache;
}
