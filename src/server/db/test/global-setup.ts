import pg from "pg";
import { ENTORNO_DE_PRUEBA } from "../../../../vitest.config";
import { credentialsFromUrl } from "../tasks";
import { runMigrations } from "../migrate";

/**
 * Prepara la base de pruebas, siempre `atalaya_test` en el servidor de desarrollo (puerto 5460):
 * la crea si falta, la deja vacía y aplica las migraciones reales. Nunca toca otra base.
 */
export default async function setup(): Promise<void> {
  const base = new URL(ENTORNO_DE_PRUEBA.DATABASE_OWNER_URL);
  const nombre = base.pathname.slice(1);
  if (nombre !== "atalaya_test" || base.port !== "5460" || !["localhost", "127.0.0.1"].includes(base.hostname)) {
    throw new Error("Las pruebas solo pueden usar la base atalaya_test del Postgres de desarrollo (puerto 5460).");
  }

  const admin = new pg.Pool({ connectionString: ENTORNO_DE_PRUEBA.DATABASE_OWNER_URL.replace(`/${nombre}`, "/postgres"), max: 1 });
  try {
    const existe = await admin.query("select 1 from pg_database where datname = $1", [nombre]);
    if (existe.rowCount === 0) await admin.query(`create database ${nombre}`);
  } finally {
    await admin.end();
  }

  const owner = new pg.Pool({ connectionString: ENTORNO_DE_PRUEBA.DATABASE_OWNER_URL, max: 1 });
  try {
    await owner.query("drop schema if exists public cascade");
    await owner.query("drop schema if exists pgboss cascade");
    await owner.query("drop schema if exists drizzle cascade");
    await owner.query("create schema public");
    await runMigrations(owner, {
      web: credentialsFromUrl(ENTORNO_DE_PRUEBA.DATABASE_URL),
      worker: credentialsFromUrl(ENTORNO_DE_PRUEBA.DATABASE_WORKER_URL),
    });
  } finally {
    await owner.end();
  }
}
