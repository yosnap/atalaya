import { describe, expect, it } from "vitest";
import { EntornoInvalidoError, loadEnv } from "./env";

const CLAVE_A = Buffer.alloc(32, 7).toString("base64");
const CLAVE_B = Buffer.alloc(32, 9).toString("base64");

const valido = {
  DATABASE_URL: "postgres://usuario:contrasena-canario@localhost:5460/atalaya",
  BETTER_AUTH_SECRET: "s".repeat(40),
  BETTER_AUTH_URL: "http://localhost:3060",
  ATALAYA_ADMIN_EMAIL: "Admin@Example.com",
  ATALAYA_MASTER_KEYS: `1:${CLAVE_A},2:${CLAVE_B}`,
  ATALAYA_MASTER_KEY_ACTIVE: "2",
};

function mensajeDeError(entorno: Record<string, string | undefined>): string {
  try {
    loadEnv(entorno);
  } catch (error) {
    expect(error).toBeInstanceOf(EntornoInvalidoError);
    return (error as Error).message;
  }
  throw new Error("Se esperaba un error de entorno");
}

describe("loadEnv", () => {
  it("acepta un entorno completo y normaliza los valores", () => {
    const env = loadEnv(valido);
    expect(env.ATALAYA_ADMIN_EMAIL).toBe("admin@example.com");
    expect(env.ATALAYA_MASTER_KEY_ACTIVE).toBe(2);
    expect([...env.ATALAYA_MASTER_KEYS.keys()]).toEqual([1, 2]);
    expect(env.ATALAYA_TRUSTED_ORIGINS).toEqual(["http://localhost:3060"]);
    expect(env.ATALAYA_TRUSTED_PROXIES).toEqual([]);
  });

  it.each(Object.keys(valido))("falla nombrando %s cuando falta", (variable) => {
    const entorno: Record<string, string | undefined> = { ...valido };
    delete entorno[variable];
    const mensaje = mensajeDeError(entorno);
    expect(mensaje).toContain(variable);
  });

  it("trata una cadena vacía como variable ausente", () => {
    const mensaje = mensajeDeError({ ...valido, ATALAYA_ADMIN_EMAIL: "" });
    expect(mensaje).toContain("ATALAYA_ADMIN_EMAIL");
  });

  it("no muestra ningún valor recibido en el error", () => {
    const canarios = {
      DATABASE_URL: "mysql://canario-url-123",
      BETTER_AUTH_SECRET: "canario-corto",
      BETTER_AUTH_URL: "canario-no-es-url",
      ATALAYA_ADMIN_EMAIL: "canario-no-es-correo",
      ATALAYA_MASTER_KEYS: "canario-llavero",
      ATALAYA_MASTER_KEY_ACTIVE: "canario-version",
    };
    const mensaje = mensajeDeError(canarios);
    for (const variable of Object.keys(canarios)) expect(mensaje).toContain(variable);
    expect(mensaje).not.toContain("canario");
  });

  it("rechaza una clave maestra de longitud incorrecta sin mostrarla", () => {
    const corta = Buffer.alloc(16, 3).toString("base64");
    const mensaje = mensajeDeError({ ...valido, ATALAYA_MASTER_KEYS: `1:${corta}`, ATALAYA_MASTER_KEY_ACTIVE: "1" });
    expect(mensaje).toContain("ATALAYA_MASTER_KEYS");
    expect(mensaje).not.toContain(corta);
  });

  it("las URLs de los roles del trabajador y del propietario son opcionales y se validan", () => {
    const env = loadEnv(valido);
    expect(env.DATABASE_WORKER_URL).toBeUndefined();
    expect(env.DATABASE_OWNER_URL).toBeUndefined();
    const mensaje = mensajeDeError({ ...valido, DATABASE_WORKER_URL: "mysql://canario-rol-456" });
    expect(mensaje).toContain("DATABASE_WORKER_URL");
    expect(mensaje).not.toContain("canario");
  });

  it("exige que la versión activa exista en el llavero", () => {
    const mensaje = mensajeDeError({ ...valido, ATALAYA_MASTER_KEY_ACTIVE: "5" });
    expect(mensaje).toContain("ATALAYA_MASTER_KEY_ACTIVE");
  });

  it("exige las credenciales de Google juntas o ninguna", () => {
    const mensaje = mensajeDeError({ ...valido, GOOGLE_CLIENT_ID: "id-de-prueba" });
    expect(mensaje).toContain("GOOGLE_CLIENT_SECRET");
    expect(mensaje).not.toContain("id-de-prueba");
  });

  it("el interruptor del navegador está activo por defecto y admite true/false, 1/0, si/no", () => {
    expect(loadEnv(valido).ATALAYA_BROWSER_CHECK).toBe(true);
    for (const [v, esperado] of [["false", false], ["0", false], ["no", false], ["TRUE", true], ["si", true]] as const) {
      expect(loadEnv({ ...valido, ATALAYA_BROWSER_CHECK: v }).ATALAYA_BROWSER_CHECK).toBe(esperado);
    }
    expect(mensajeDeError({ ...valido, ATALAYA_BROWSER_CHECK: "quizas" })).toContain("ATALAYA_BROWSER_CHECK");
  });

  it("la clave de datos públicos de Google es opcional, y vacía cuenta como ausente", () => {
    expect(loadEnv(valido).GOOGLE_PUBLIC_DATA_API_KEY).toBeUndefined();
    expect(loadEnv({ ...valido, GOOGLE_PUBLIC_DATA_API_KEY: "" }).GOOGLE_PUBLIC_DATA_API_KEY).toBeUndefined();
    expect(loadEnv({ ...valido, GOOGLE_PUBLIC_DATA_API_KEY: "clave-de-prueba" }).GOOGLE_PUBLIC_DATA_API_KEY).toBe("clave-de-prueba");
  });
});
