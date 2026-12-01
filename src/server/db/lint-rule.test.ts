import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const MENSAJE = "La conexión a la base de datos es privada";

async function avisos(codigo: string, ruta: string): Promise<string[]> {
  const eslint = new ESLint({ cwd: process.cwd() });
  const [resultado] = await eslint.lintText(codigo, { filePath: ruta });
  return (resultado?.messages ?? []).filter((m) => m.message.includes(MENSAJE)).map((m) => m.message);
}

describe("regla de lint de la conexión a la base de datos", () => {
  const fuera = "src/server/routes/ejemplo.ts";

  it.each([
    ['import { getDatabase } from "../db/connection";'],
    ['import { getDatabase } from "@/server/db/connection";'],
    ['import pg from "pg";'],
    ['import { drizzle } from "drizzle-orm/node-postgres";'],
    ['export const cargar = () => import("../db/connection");'],
    ['export const cargarPg = () => import("pg");'],
  ])("falla fuera de la capa de acceso: %s", async (codigo) => {
    expect((await avisos(`${codigo}\n`, fuera)).length).toBeGreaterThan(0);
  });

  it("permite la capa pública de la base de datos", async () => {
    expect(await avisos('import { forWorkspace } from "../db";\nexport const f = forWorkspace;\n', fuera)).toEqual([]);
  });

  it("permite importar la conexión dentro de la capa de acceso", async () => {
    expect(await avisos('import { getDatabase } from "./connection";\nexport const g = getDatabase;\n', "src/server/db/ejemplo.ts")).toEqual([]);
  });
});
