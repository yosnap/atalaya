import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { user } from "../db/schema/auth";
import { closeDatabasesAfterAll, expectPgError, ownerDb, webDb } from "../db/test/helpers";
import { BARRA_GRUPOS_POR_DEFECTO, CLAVE_BARRA_GRUPOS, leerBarraGrupos } from "../../shared/preferencias-barra";
import { entradaBarraGrupos, escribirPreferenciaDeUsuario, leerPreferenciaDeUsuario } from "./preferencias-functions";

closeDatabasesAfterAll();

async function crearUsuario(): Promise<string> {
  const id = `usuario-${randomUUID()}`;
  await ownerDb().insert(user).values({ id, name: id, email: `${id}@ejemplo.com`, emailVerified: true });
  return id;
}

describe("preferencias de interfaz por usuario", () => {
  it("cada usuario ve solo lo suyo y la preferencia persiste entre lecturas", async () => {
    const a = await crearUsuario();
    const b = await crearUsuario();
    await escribirPreferenciaDeUsuario(webDb(), a, CLAVE_BARRA_GRUPOS, { plegados: ["buscar"] });
    await escribirPreferenciaDeUsuario(webDb(), b, CLAVE_BARRA_GRUPOS, { plegados: ["marketing", "seguimiento"] });
    // Una segunda lectura (otro navegador, otra sesión del mismo usuario) devuelve lo mismo.
    expect(leerBarraGrupos(await leerPreferenciaDeUsuario(webDb(), a, CLAVE_BARRA_GRUPOS))).toEqual({ plegados: ["buscar"] });
    expect(leerBarraGrupos(await leerPreferenciaDeUsuario(webDb(), b, CLAVE_BARRA_GRUPOS))).toEqual({ plegados: ["marketing", "seguimiento"] });
    // Sobrescribir la de uno no toca la del otro.
    await escribirPreferenciaDeUsuario(webDb(), a, CLAVE_BARRA_GRUPOS, { plegados: [] });
    expect(leerBarraGrupos(await leerPreferenciaDeUsuario(webDb(), b, CLAVE_BARRA_GRUPOS)).plegados).toHaveLength(2);
  });

  it("sin fila guardada, todo abierto", async () => {
    const c = await crearUsuario();
    expect(await leerPreferenciaDeUsuario(webDb(), c, CLAVE_BARRA_GRUPOS)).toBeUndefined();
    expect(leerBarraGrupos(undefined)).toEqual(BARRA_GRUPOS_POR_DEFECTO);
  });

  it("un valor corrupto vuelve al valor por defecto", () => {
    expect(leerBarraGrupos({ plegados: [42] })).toEqual(BARRA_GRUPOS_POR_DEFECTO);
    expect(leerBarraGrupos("x")).toEqual(BARRA_GRUPOS_POR_DEFECTO);
  });

  it("el rol de la web no puede borrar preferencias", async () => {
    const d = await crearUsuario();
    await escribirPreferenciaDeUsuario(webDb(), d, CLAVE_BARRA_GRUPOS, { plegados: ["buscar"] });
    await expectPgError(webDb().execute(sql`delete from user_ui_preference where user_id = ${d}`), "42501");
  });

  it("la base rechaza claves con formato inválido y valores demasiado grandes", async () => {
    const e = await crearUsuario();
    await expectPgError(escribirPreferenciaDeUsuario(webDb(), e, "Clave Mala", {}), "23514");
    await expectPgError(escribirPreferenciaDeUsuario(webDb(), e, "barra.grande", { x: "a".repeat(3000) }), "23514");
  });
});

describe("entrada de setBarraGrupos", () => {
  it("rechaza claves mal formadas y exceso de grupos con un ZodError que runUi registra", () => {
    expect(() => entradaBarraGrupos.parse({ plegados: ["Mal Grupo"] })).toThrow();
    expect(() => entradaBarraGrupos.parse({ plegados: Array.from({ length: 25 }, (_, i) => `g${i}`) })).toThrow();
    expect(() => entradaBarraGrupos.parse(null)).toThrow();
    expect(entradaBarraGrupos.parse({ plegados: ["buscar"] })).toEqual({ plegados: ["buscar"] });
  });
});
