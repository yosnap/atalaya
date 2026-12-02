import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { ENTORNO_DE_PRUEBA } from "../../../vitest.config";
import { withSchema } from "./connection";
import { MIGRATIONS_FOLDER } from "./migrate";

const BASE = "atalaya_test_datos_previos";
const urlDe = (base: string) => ENTORNO_DE_PRUEBA.DATABASE_OWNER_URL.replace(/\/[^/]+$/, `/${base}`);
const TAG_ESQUEMA_NUEVO = "0005_esquema-conexiones-y-sincronizacion";

describe("migración del esquema de conexiones con datos de la versión anterior", () => {
  const admin = new pg.Pool({ connectionString: urlDe("postgres"), max: 1 });
  const carpetas: string[] = [];
  afterAll(async () => {
    await admin.query(`drop database if exists ${BASE} with (force)`);
    await admin.end();
    for (const carpeta of carpetas) rmSync(carpeta, { recursive: true, force: true });
  });

  it("conserva webs, conexiones y credenciales y completa las columnas nuevas", async () => {
    // Carpeta con las migraciones anteriores a la nueva: simula una base de la 0.1.2.
    const previa = mkdtempSync(join(tmpdir(), "atalaya-migraciones-"));
    carpetas.push(previa);
    cpSync(MIGRATIONS_FOLDER, previa, { recursive: true });
    const rutaDiario = join(previa, "meta/_journal.json");
    const diario = JSON.parse(readFileSync(rutaDiario, "utf8")) as { entries: { tag: string }[] };
    const indice = diario.entries.findIndex((e) => e.tag === TAG_ESQUEMA_NUEVO);
    expect(indice).toBeGreaterThan(0);
    diario.entries = diario.entries.slice(0, indice);
    writeFileSync(rutaDiario, JSON.stringify(diario));

    await admin.query(`drop database if exists ${BASE} with (force)`);
    await admin.query(`create database ${BASE}`);
    const owner = new pg.Pool({ connectionString: urlDe(BASE), max: 1 });
    try {
      await migrate(withSchema(owner), { migrationsFolder: previa });
      const sellado = "v1:AAAAAAAAAAAAAAAA:AAAA:AAAAAAAAAAAAAAAAAAAAAA";
      await owner.query(`insert into organization (id, name, slug, created_at) values ('e1', 'e1', 'e1', now())`);
      const web = await owner.query<{ id: string }>(
        `insert into site (workspace_id, name, domain) values ('e1', 'Web', 'ejemplo.com') returning id`,
      );
      await owner.query(
        `insert into connection (workspace_id, site_id, source, credentials_encrypted) values ('e1', $1, 'search_console', $2)`,
        [web.rows[0]!.id, sellado],
      );

      await migrate(withSchema(owner), { migrationsFolder: MIGRATIONS_FOLDER });

      const { rows } = await owner.query(
        `select source, credentials_encrypted, provider_account_id, resource_meta, day_basis, last_ok_at from connection`,
      );
      expect(rows).toEqual([
        { source: "search_console", credentials_encrypted: sellado, provider_account_id: null, resource_meta: {}, day_basis: null, last_ok_at: null },
      ]);
      expect((await owner.query(`select count(*)::int as n from site`)).rows[0]).toEqual({ n: 1 });
    } finally {
      await owner.end();
    }
  });
});
