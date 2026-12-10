import { createServerFn } from "@tanstack/react-start";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getAuthDatabase, type Database } from "../db";
import { userUiPreference } from "../db/schema/preferencias";
import { BARRA_GRUPOS_POR_DEFECTO, CLAVE_BARRA_GRUPOS, esquemaBarraGrupos, leerBarraGrupos, type BarraGrupos } from "../../shared/preferencias-barra";
import { runUi } from "./run-ui";
import { requireSesionDePanel } from "./session";

/**
 * Lee la preferencia de un usuario. El usuario sale siempre de la sesión y es parte de la condición: ninguna
 * lectura cruza usuarios.
 */
export async function leerPreferenciaDeUsuario(db: Database, userId: string, clave: string): Promise<unknown> {
  const [fila] = await db
    .select({ value: userUiPreference.value })
    .from(userUiPreference)
    .where(and(eq(userUiPreference.userId, userId), eq(userUiPreference.key, clave)))
    .limit(1);
  return fila?.value;
}

/** Escribe (o sobrescribe) la preferencia del usuario indicado; nunca toca la fila de otro. */
export async function escribirPreferenciaDeUsuario(db: Database, userId: string, clave: string, valor: unknown): Promise<void> {
  await db
    .insert(userUiPreference)
    .values({ userId, key: clave, value: valor })
    .onConflictDoUpdate({ target: [userUiPreference.userId, userUiPreference.key], set: { value: valor, updatedAt: sql`now()` } });
}

export const entradaBarraGrupos = z.object({ plegados: esquemaBarraGrupos.shape.plegados });

/** Grupos plegados de la barra del usuario de la sesión. Sin fila guardada, todo abierto. */
export const getBarraGrupos = createServerFn({ method: "GET" }).handler(() =>
  runUi<BarraGrupos>("preferencias.barra_leer", {}, async () => {
    const sesion = await requireSesionDePanel();
    const valor = await leerPreferenciaDeUsuario(getAuthDatabase(), sesion.userId, CLAVE_BARRA_GRUPOS);
    return valor === undefined ? BARRA_GRUPOS_POR_DEFECTO : leerBarraGrupos(valor);
  }),
);

/** Guarda los grupos plegados de la barra del usuario de la sesión (nunca los de otro). */
export const setBarraGrupos = createServerFn({ method: "POST" })
  .validator((bruto: unknown) => bruto)
  .handler(({ data: bruto }) =>
    runUi<BarraGrupos>("preferencias.barra_guardar", { grupos: Array.isArray((bruto as { plegados?: unknown })?.plegados) ? (bruto as { plegados: unknown[] }).plegados.length : null }, async () => {
      // La validación va dentro de runUi: un rechazo se registra y vuelve como error de campo, no como 500.
      const entrada = entradaBarraGrupos.parse(bruto);
      const sesion = await requireSesionDePanel();
      const valor = leerBarraGrupos(entrada);
      await escribirPreferenciaDeUsuario(getAuthDatabase(), sesion.userId, CLAVE_BARRA_GRUPOS, valor);
      return valor;
    }),
  );
