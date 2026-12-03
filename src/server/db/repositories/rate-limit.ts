import { and, lt, sql } from "drizzle-orm";
import type { Database } from "../connection";
import { rateLimitCounter } from "../schema/core";

/** Inicio de la ventana fija que contiene `now`, alineada al epoch. */
export function windowStartFor(now: Date, windowSeconds: number): Date {
  const tamano = windowSeconds * 1000;
  return new Date(Math.floor(now.getTime() / tamano) * tamano);
}

/**
 * Suma un golpe al contador de un cubo en su ventana actual y devuelve el total tras sumarlo.
 * El upsert es atómico en Postgres, así que varios procesos web comparten el mismo contador.
 * El reloj se recibe por parámetro para poder simular el paso del tiempo en las pruebas.
 */
export async function consumeRateLimit(
  db: Database,
  bucket: string,
  windowSeconds: number,
  now: Date,
): Promise<{ hits: number; windowStart: Date }> {
  const windowStart = windowStartFor(now, windowSeconds);
  const [fila] = await db
    .insert(rateLimitCounter)
    .values({ bucket, windowSeconds, windowStart, hits: 1 })
    .onConflictDoUpdate({
      target: [rateLimitCounter.bucket, rateLimitCounter.windowSeconds, rateLimitCounter.windowStart],
      set: { hits: sql`${rateLimitCounter.hits} + 1` },
    })
    .returning({ hits: rateLimitCounter.hits });
  return { hits: fila!.hits, windowStart };
}

/** Borra los contadores cuya ventana terminó (inicio más duración) antes de `before`. Devuelve cuántos. */
export async function purgeRateLimits(db: Database, before: Date): Promise<number> {
  const borradas = await db
    .delete(rateLimitCounter)
    .where(and(lt(sql`${rateLimitCounter.windowStart} + ${rateLimitCounter.windowSeconds} * interval '1 second'`, before)))
    .returning({ bucket: rateLimitCounter.bucket });
  return borradas.length;
}
