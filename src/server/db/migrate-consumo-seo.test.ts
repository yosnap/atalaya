import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { ENTORNO_DE_PRUEBA } from "../../../vitest.config";
import { SEO_FEATURES } from "../../shared/seo";
import { withSchema } from "./connection";
import { MIGRATIONS_FOLDER } from "./migrate";

const BASE = "atalaya_test_consumo_seo";
const urlDe = (base: string) => ENTORNO_DE_PRUEBA.DATABASE_OWNER_URL.replace(/\/[^/]+$/, `/${base}`);
const TAG_FUNCIONES = "0040_consumo_funciones_seo";

describe("migración de los interruptores de funciones de pago con datos previos", () => {
  const admin = new pg.Pool({ connectionString: urlDe("postgres"), max: 1 });
  const carpetas: string[] = [];
  afterAll(async () => {
    await admin.query(`drop database if exists ${BASE} with (force)`);
    await admin.end();
    for (const carpeta of carpetas) rmSync(carpeta, { recursive: true, force: true });
  });

  it("enciende las seis funciones solo en las webs con el módulo SEO activo y conserva el gasto de hoy", async () => {
    const previa = mkdtempSync(join(tmpdir(), "atalaya-migraciones-"));
    carpetas.push(previa);
    cpSync(MIGRATIONS_FOLDER, previa, { recursive: true });
    const rutaDiario = join(previa, "meta/_journal.json");
    const diario = JSON.parse(readFileSync(rutaDiario, "utf8")) as { entries: { tag: string }[] };
    const indice = diario.entries.findIndex((e) => e.tag === TAG_FUNCIONES);
    expect(indice).toBeGreaterThan(0);
    diario.entries = diario.entries.slice(0, indice);
    writeFileSync(rutaDiario, JSON.stringify(diario));

    await admin.query(`drop database if exists ${BASE} with (force)`);
    await admin.query(`create database ${BASE}`);
    const owner = new pg.Pool({ connectionString: urlDe(BASE), max: 1 });
    try {
      await migrate(withSchema(owner), { migrationsFolder: previa });
      for (const id of ["e1", "e2"]) await owner.query(`insert into organization (id, name, slug, created_at) values ($1, $1, $1, now())`, [id]);
      const nueva = async (espacio: string, dominio: string) =>
        (await owner.query<{ id: string }>(`insert into site (workspace_id, name, domain) values ($1, $2, $2) returning id`, [espacio, dominio])).rows[0]!.id;
      const conSeo = await nueva("e1", "con-seo.com"); // sin palabras ni competidores: también se enciende
      const sinModuloWeb = await nueva("e1", "sin-modulo-web.com");
      const apagadaWeb = await nueva("e1", "web-apagada.com");
      const otroEspacio = await nueva("e2", "otro-espacio.com");
      await owner.query(`insert into workspace_module (workspace_id, module, enabled) values ('e1', 'seo', true), ('e2', 'seo', false)`);
      await owner.query(
        `insert into site_module (workspace_id, site_id, module, enabled) values ('e1', $1, 'seo', true), ('e1', $2, 'seo', false), ('e2', $3, 'seo', true)`,
        [conSeo, apagadaWeb, otroEspacio],
      );
      await owner.query(`insert into workspace_setting (workspace_id) values ('e1')`);

      await migrate(withSchema(owner), { migrationsFolder: MIGRATIONS_FOLDER });

      const filas = await owner.query<{ site_id: string; feature: string; enabled: boolean; workspace_id: string }>(`select site_id, feature, enabled, workspace_id from seo_site_feature order by feature`);
      expect(filas.rows.map((f) => f.site_id)).toEqual(Array(SEO_FEATURES.length - 1).fill(conSeo));
      expect(filas.rows.every((f) => f.enabled && f.workspace_id === "e1")).toBe(true);
      expect(filas.rows.map((f) => f.feature).sort()).toEqual(SEO_FEATURES.filter((f) => f !== "geo").sort());
      expect([sinModuloWeb, apagadaWeb, otroEspacio].some((id) => filas.rows.some((f) => f.site_id === id))).toBe(false);
      const ajuste = await owner.query<{ usd_eur_rate: string }>(`select usd_eur_rate from workspace_setting where workspace_id = 'e1'`);
      expect(Number(ajuste.rows[0]!.usd_eur_rate)).toBeCloseTo(0.92, 4);
    } finally {
      await owner.end();
    }
  });
});
