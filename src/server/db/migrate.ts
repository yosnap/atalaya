import { resolve } from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getConstructionPlans, getMigrationPlans } from "pg-boss";
import type { Pool } from "pg";
import { applyGrants, ensureRoles, type RoleCredentials } from "./roles";
import { withSchema } from "./connection";

/** Esquema de pg-boss. Lo crea este paso de migración con el rol propietario, nunca el trabajador al arrancar. */
export const PGBOSS_SCHEMA = "pgboss";

export const MIGRATIONS_FOLDER = resolve(import.meta.dirname, "../../../drizzle");

export type MigrationStep = "roles" | "esquema" | "pg-boss" | "permisos";

/** Cada ejecución es idempotente: sobre una base ya migrada no cambia nada. */
export async function runMigrations(
  owner: Pool,
  roles: { web: RoleCredentials; worker: RoleCredentials },
  alTerminar?: (paso: MigrationStep) => void,
): Promise<void> {
  await ensureRoles(owner, roles);
  alTerminar?.("roles");

  await migrate(withSchema(owner), { migrationsFolder: MIGRATIONS_FOLDER });
  alTerminar?.("esquema");

  await installOrUpgradePgBoss(owner);
  alTerminar?.("pg-boss");

  await applyGrants(owner, { web: roles.web.name, worker: roles.worker.name }, PGBOSS_SCHEMA);
  alTerminar?.("permisos");
}

/** Última versión del esquema que instala la versión de pg-boss del proyecto. */
function latestPgBossVersion(): number {
  const coincidencia = /INSERT INTO [a-z_.]*version\s*\(version\)\s*VALUES\s*\('(\d+)'\)/i.exec(
    getConstructionPlans(PGBOSS_SCHEMA),
  );
  if (!coincidencia) throw new Error("No se pudo determinar la versión del esquema de pg-boss.");
  return Number(coincidencia[1]);
}

async function installOrUpgradePgBoss(owner: Pool): Promise<void> {
  const existe = await owner.query<{ existe: boolean }>(
    "select to_regclass($1) is not null as existe",
    [`${PGBOSS_SCHEMA}.version`],
  );
  if (!existe.rows[0]?.existe) {
    await owner.query(getConstructionPlans(PGBOSS_SCHEMA));
    return;
  }
  const actual = await owner.query<{ version: number }>(`select version from ${PGBOSS_SCHEMA}.version limit 1`);
  const version = actual.rows[0]?.version;
  if (version === undefined) throw new Error("El esquema de pg-boss existe pero no tiene versión registrada.");
  if (version < latestPgBossVersion()) await owner.query(getMigrationPlans(PGBOSS_SCHEMA, version));
}
