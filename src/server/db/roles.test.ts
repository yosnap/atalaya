import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { PERMISOS_TRABAJADOR, PERMISOS_WEB } from "./roles";
import { closeDatabasesAfterAll, createWorkspace, expectPgError, ownerDb, uniqueDomain, webDb, workerDb } from "./test/helpers";

closeDatabasesAfterAll();

describe("roles de base de datos", () => {
  it("toda tabla de public tiene entrada explícita en los permisos de la web", async () => {
    const { rows } = await ownerDb().execute(
      sql`select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`,
    );
    const tablas = (rows as { table_name: string }[]).map((r) => r.table_name).sort();
    expect(Object.keys(PERMISOS_WEB).sort()).toEqual(tablas);
    for (const tabla of Object.keys(PERMISOS_TRABAJADOR)) expect(tablas).toContain(tabla);
  });

  it("ni la web ni el trabajador pueden crear ni alterar tablas", async () => {
    for (const db of [webDb(), workerDb()]) {
      // 42501 = permiso insuficiente; 42P01 no valdría: la tabla existe.
      await expectPgError(db.execute(sql`create table intruso (id int)`), "42501");
      await expectPgError(db.execute(sql`alter table site add column intruso int`), "42501");
      await expectPgError(db.execute(sql`drop table site`), "42501");
      await expectPgError(db.execute(sql`create schema intruso`), "42501");
    }
  });

  it("ni la web ni el trabajador son superusuarios ni pueden crear roles o bases", async () => {
    const { rows } = await ownerDb().execute(
      sql`select rolname, rolsuper, rolcreaterole, rolcreatedb from pg_roles where rolname in ('atalaya_test_web', 'atalaya_test_worker')`,
    );
    expect(rows).toHaveLength(2);
    for (const rol of rows as { rolsuper: boolean; rolcreaterole: boolean; rolcreatedb: boolean }[]) {
      expect(rol).toMatchObject({ rolsuper: false, rolcreaterole: false, rolcreatedb: false });
    }
  });

  it("el trabajador no puede escribir en las webs ni leer las claves de API, y la web no escribe métricas", async () => {
    const espacio = await createWorkspace();
    const web = await espacio.sites.create({ name: "Web", domain: uniqueDomain() });
    await expect(workerDb().execute(sql`delete from site where id = ${web.id}`)).rejects.toThrow();
    await expect(workerDb().execute(sql`select * from workspace_api_key limit 1`)).rejects.toThrow();
    await expect(workerDb().execute(sql`select * from session limit 1`)).rejects.toThrow();
    await expect(
      webDb().execute(
        sql`insert into metric_daily (workspace_id, site_id, module, source, metric, date, value)
            values (${espacio.workspaceId}, ${web.id}, 'seo', 'x', 'y', '2026-11-30', 1)`,
      ),
    ).rejects.toThrow();
  });

  it("solo el trabajador opera sobre el esquema de pg-boss", async () => {
    await expect(workerDb().execute(sql`select count(*) from pgboss.version`)).resolves.toBeDefined();
    await expect(webDb().execute(sql`select count(*) from pgboss.version`)).rejects.toThrow();
    await expect(workerDb().execute(sql`create table pgboss.intruso (id int)`)).rejects.toThrow();
  });

  it("el esquema de pg-boss queda instalado por el paso de migración", async () => {
    const { rows } = await ownerDb().execute(sql`select version from pgboss.version`);
    expect((rows as { version: number }[])[0]?.version).toBeGreaterThan(0);
  });
});
