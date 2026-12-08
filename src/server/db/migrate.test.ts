import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { ENTORNO_DE_PRUEBA } from "../../../vitest.config";
import { runMigrations } from "./migrate";
import { assertDistinctFromOwner, credentialsFromUrl } from "./tasks";

const BASE_TEMPORAL = "atalaya_test_migracion";
const urlDe = (base: string) => ENTORNO_DE_PRUEBA.DATABASE_OWNER_URL.replace(/\/[^/]+$/, `/${base}`);

const roles = {
  web: credentialsFromUrl(ENTORNO_DE_PRUEBA.DATABASE_URL),
  worker: credentialsFromUrl(ENTORNO_DE_PRUEBA.DATABASE_WORKER_URL),
};

/** Estado observable del esquema: tablas, columnas, restricciones, migraciones aplicadas y permisos. */
async function instantanea(owner: pg.Pool): Promise<unknown> {
  const consultas = {
    columnas: `select table_schema, table_name, column_name, data_type, is_nullable, column_default
               from information_schema.columns where table_schema in ('public', 'pgboss') order by 1, 2, 3`,
    restricciones: `select conrelid::regclass::text as tabla, conname, pg_get_constraintdef(oid) as definicion
                    from pg_constraint where connamespace in ('public'::regnamespace, 'pgboss'::regnamespace) order by 1, 2`,
    permisos: `select grantee, table_schema, table_name, privilege_type
               from information_schema.role_table_grants where grantee like 'atalaya_test_%' order by 1, 2, 3, 4`,
    migraciones: `select hash from drizzle.__drizzle_migrations order by id`,
    versionCola: `select version from pgboss.version`,
  };
  const resultado: Record<string, unknown> = {};
  for (const [nombre, consulta] of Object.entries(consultas)) resultado[nombre] = (await owner.query(consulta)).rows;
  return resultado;
}

describe("migración", () => {
  const admin = new pg.Pool({ connectionString: urlDe("postgres"), max: 1 });
  afterAll(async () => {
    await admin.query(`drop database if exists ${BASE_TEMPORAL} with (force)`);
    await admin.end();
  });

  it("crea el esquema desde una base vacía y repetirla no cambia nada", async () => {
    await admin.query(`drop database if exists ${BASE_TEMPORAL} with (force)`);
    await admin.query(`create database ${BASE_TEMPORAL}`);
    const owner = new pg.Pool({ connectionString: urlDe(BASE_TEMPORAL), max: 1 });
    try {
      const pasos: string[] = [];
      await runMigrations(owner, roles, (paso) => pasos.push(paso));
      expect(pasos).toEqual(["roles", "esquema", "pg-boss", "colas", "permisos"]);

      const primera = await instantanea(owner);
      const tablas = (primera as { columnas: { table_schema: string; table_name: string }[] }).columnas;
      for (const tabla of ["site", "connection", "metric_daily", "site_external_ref", "organization", "rate_limit_counter"]) {
        expect(tablas.some((c) => c.table_schema === "public" && c.table_name === tabla), tabla).toBe(true);
      }

      await runMigrations(owner, roles);
      expect(await instantanea(owner)).toEqual(primera);
    } finally {
      await owner.end();
    }
    // Crea una base de verdad y corre todas las migraciones dos veces: bajo carga de la suite completa
    // supera los 5 s por defecto; el trabajo es real, así que le damos margen.
  }, 30000);
});

describe("roles distintos del propietario", () => {
  it("rechaza con un mensaje claro que el rol web o el del trabajador sea el propietario", () => {
    expect(() => assertDistinctFromOwner("atalaya_owner", { web: "atalaya_owner", worker: "atalaya_worker" })).toThrow(
      /DATABASE_WEB_URL.*propietario/,
    );
    expect(() => assertDistinctFromOwner("atalaya_owner", { web: "atalaya_web", worker: "atalaya_owner" })).toThrow(
      /DATABASE_WORKER_URL.*propietario/,
    );
    expect(() => assertDistinctFromOwner("atalaya_owner", { web: "atalaya_web", worker: "atalaya_worker" })).not.toThrow();
  });
});
