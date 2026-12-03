import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { crearLogger } from "./logger";

const CLAVE_MAESTRA = Buffer.alloc(32, 5).toString("base64");
const CLAVE_API = "atl_Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MGFiY2RlZmdoaWo";

function logger() {
  const lineas: string[] = [];
  const destino = new Writable({
    write(trozo, _codificacion, siguiente) {
      lineas.push(trozo.toString());
      siguiente();
    },
  });
  return { log: crearLogger({ level: "debug", secretos: [CLAVE_MAESTRA], destino }), lineas };
}

describe("logger", () => {
  it("emite una línea JSON por evento", () => {
    const { log, lineas } = logger();
    log.info({ ruta: "/api/v1/health" }, "petición");
    expect(lineas).toHaveLength(1);
    const evento = JSON.parse(lineas[0] ?? "");
    expect(evento).toMatchObject({ level: "info", ruta: "/api/v1/health", msg: "petición" });
  });

  it("redacta las cabeceras de autorización y cookies", () => {
    const { log, lineas } = logger();
    log.info({
      req: {
        headers: {
          authorization: `Bearer ${CLAVE_API}`,
          cookie: "sesion=valor-canario",
          "x-api-key": "otra-clave-canario",
          accept: "application/json",
        },
      },
    });
    const salida = lineas.join("");
    expect(salida).not.toContain(CLAVE_API);
    expect(salida).not.toContain("valor-canario");
    expect(salida).not.toContain("otra-clave-canario");
    expect(JSON.parse(salida).req.headers.accept).toBe("application/json");
  });

  it("redacta campos sensibles por nombre", () => {
    const { log, lineas } = logger();
    log.info({ usuario: { password: "contrasena-canario", token: "token-canario", apiKey: "k-canario" } });
    const salida = lineas.join("");
    expect(salida).not.toMatch(/canario/);
  });

  it("sustituye una clave atl_ dentro de un texto, de un campo y de un error", () => {
    const { log, lineas } = logger();
    log.warn(`clave recibida ${CLAVE_API} en la petición`);
    log.warn({ detalle: `cabecera Bearer ${CLAVE_API}` }, `fallo con ${CLAVE_API}`);
    log.error({ err: new Error(`rechazada ${CLAVE_API}`) }, "error");
    log.info({ lista: [`a ${CLAVE_API}`, { anidado: CLAVE_API }] });
    const salida = lineas.join("");
    expect(salida).not.toContain(CLAVE_API);
    expect(salida).not.toContain("atl_");
    expect(salida).toContain("[REDACTADO]");
  });

  it("sustituye la clave maestra aunque aparezca dentro de un texto", () => {
    const { log, lineas } = logger();
    log.error({ contexto: `llavero 1:${CLAVE_MAESTRA}` }, `no se pudo usar ${CLAVE_MAESTRA}`);
    log.error(new Error(`clave ${CLAVE_MAESTRA}`));
    const salida = lineas.join("");
    expect(salida).not.toContain(CLAVE_MAESTRA);
  });

  it("no falla con referencias circulares", () => {
    const { log, lineas } = logger();
    const circular: Record<string, unknown> = { nombre: "x" };
    circular.yo = circular;
    log.info({ circular });
    expect(lineas.join("")).toContain("[Circular]");
  });
});

describe("errores de base de datos", () => {
  it("no escribe los parámetros ni los valores de una consulta que falla de verdad", async () => {
    const { sql } = await import("drizzle-orm");
    const { closeDatabases, getAuthDatabase } = await import("./db");
    const { log, lineas } = logger();
    const CANARIO = "canario-hash-de-contrasena-7f3a";
    try {
      await getAuthDatabase().execute(sql`select ${CANARIO}::uuid`);
      throw new Error("la consulta debía fallar");
    } catch (error) {
      expect(JSON.stringify(Object.keys(error as object))).toContain("params");
      log.error({ err: error }, "fallo");
      log.error({ envuelto: new Error("exterior", { cause: error }) }, "fallo anidado");
    } finally {
      await closeDatabases();
    }
    const salida = lineas.join("");
    expect(salida).not.toContain(CANARIO);
    expect(salida).not.toContain("Failed query");
    expect(salida).toContain("22P02");
  });
});

describe("secretos del proveedor de IA", () => {
  it("redacta el token de la suscripción de Claude y las claves de API si salen en un mensaje", () => {
    const lineas: string[] = [];
    const destino = new Writable({
      write(trozo, _codificacion, siguiente) {
        lineas.push(trozo.toString());
        siguiente();
      },
    });
    const token = "sk-ant-oat-canario-del-token-de-suscripcion";
    const clave = "sk-ant-api-canario-de-la-clave";
    const log = crearLogger({ level: "debug", secretos: [token, clave], destino });
    log.error({ err: { mensaje: `fallo con ${token} y ${clave}` }, detalle: `${token}` }, "fallo del proveedor");
    const salida = lineas.join("\n");
    expect(salida).not.toContain(token);
    expect(salida).not.toContain(clave);
  });
});
