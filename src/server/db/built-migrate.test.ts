import { spawnSync } from "node:child_process";
import pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { ENTORNO_DE_PRUEBA } from "../../../vitest.config";
import { withScratchDatabase } from "./test/helpers";
import { buildScripts, builtScript, RAIZ } from "../cli/test/built-scripts";

const BASE = "atalaya_test_migracion_construida";
const urlDeLaBase = ENTORNO_DE_PRUEBA.DATABASE_OWNER_URL.replace(/\/[^/]+$/, `/${BASE}`);

describe("comando db:migrate construido", () => {
  beforeAll(buildScripts);

  it("migra una base vacía con Node encontrando las migraciones junto a lo construido", async () => {
    await withScratchDatabase(BASE, async () => {
      const migrar = () =>
        spawnSync("node", [builtScript("migrate")], {
          cwd: RAIZ,
          env: { ...process.env, ...ENTORNO_DE_PRUEBA, DATABASE_OWNER_URL: urlDeLaBase },
          encoding: "utf8",
          timeout: 60_000,
        });
      expect(migrar().status).toBe(0);
      expect(migrar().status).toBe(0);

      const pool = new pg.Pool({ connectionString: urlDeLaBase, max: 1 });
      try {
        const { rows } = await pool.query("select count(*)::int as total from information_schema.tables where table_name = 'site'");
        expect(rows[0].total).toBe(1);
      } finally {
        await pool.end();
      }
    });
  }, 150_000);
});
