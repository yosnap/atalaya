import { Writable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import type { crearLogger } from "../logger";

const salida: string[] = [];
const destino = new Writable({
  write(trozo, _codificacion, listo) {
    salida.push(String(trozo));
    listo();
  },
});

vi.mock("../logger", async (original) => {
  const modulo = await original<{ crearLogger: typeof crearLogger }>();
  return { ...modulo, getLogger: () => modulo.crearLogger({ level: "debug", destino }) };
});

const { runUi } = await import("./run-ui");

describe("runUi", () => {
  it("un fallo de base de datos no deja en el log los parámetros ni los valores de la consulta", async () => {
    const secreto = "hash-sensible-de-la-clave-1234";
    const fallo = Object.assign(new Error(`Failed query: insert into api_key values ($1)\nparams: ${secreto}`), {
      query: "insert into api_key values ($1)",
      params: [secreto],
      code: "23505",
    });

    const resultado = await runUi("claves.emitir", { alcances: ["lectura"] }, async () => {
      throw fallo;
    });

    expect(resultado.ok).toBe(false);
    const registro = salida.join("");
    expect(registro).toContain("claves.emitir");
    expect(registro).toContain("23505");
    expect(registro).not.toContain(secreto);
    expect(registro).not.toContain("insert into api_key");
  });

  it("un error normal conserva su mensaje en el log", async () => {
    salida.length = 0;
    await runUi("webs.listar", {}, async () => {
      throw new Error("fallo de prueba visible");
    });
    expect(salida.join("")).toContain("fallo de prueba visible");
  });
});
