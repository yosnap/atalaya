/**
 * Diagnóstico de la auditoría de GTM contra el contenedor real del espacio de desarrollo.
 *
 * Lee la versión en vivo por la misma puerta que el trabajador (solo lectura, con el cliente OAuth de lectura),
 * enseña lo que devuelve la API sobre consentimiento (sin datos sensibles) y deja los hallazgos al día.
 * Es un script de un solo uso: no forma parte de la aplicación.
 */
import { eq, like } from "drizzle-orm";
import { getAuthDatabase, getWorkspaceData, closeDatabases } from "../src/server/db";
import { connection, site } from "../src/server/db/schema/core";
import { organization } from "../src/server/db/schema/auth";
import { getEnv } from "../src/server/env";
import { getLogger } from "../src/server/logger";
import { buildGtmAuditor } from "../src/server/sources/default-readers";
import { safeFetchTransport } from "../src/server/connectors/safe-fetch";

async function main(): Promise<void> {
  const env = getEnv();
  if (!env.GOOGLE_READ_CLIENT_ID && !env.GOOGLE_CLIENT_ID) {
    console.log("Sin cliente OAuth de lectura de Google en el entorno: no se puede leer GTM.");
    return;
  }
  // La escritura de hallazgos es del trabajador: con el rol de web no se puede y es lo correcto.
  process.env.DATABASE_URL = process.env.DATABASE_WORKER_URL ?? process.env.DATABASE_URL;
  const db = getAuthDatabase();
  const logger = getLogger();
  const transport = safeFetchTransport;
  const auditor = buildGtmAuditor({ db, getData: getWorkspaceData, transport, logger });
  if (!auditor) {
    console.log("No hay auditor de GTM: falta la configuración de Google.");
    return;
  }

  const espacio = (await db.select({ id: organization.id, name: organization.name }).from(organization).where(like(organization.name, "Espacio de %")).limit(1))[0];
  if (!espacio) throw new Error("No hay espacio de administrador en la base local.");

  const filas = await db
    .select({ dominio: site.domain, siteId: site.id, conexionId: connection.id,
    cuentaId: connection.providerAccountId, recurso: connection.resourceId, etiqueta: connection.resourceLabel })
    .from(connection)
    .innerJoin(site, eq(site.id, connection.siteId))
    .where(eq(connection.source, "gtm"));

  for (const fila of filas) {
    console.log(`\n== ${fila.dominio} · ${fila.etiqueta} (${fila.recurso})`);
    const resultado = await auditor.audit({ workspaceId: espacio.id, siteId: fila.siteId, connectionId: fila.conexionId });
    if (!resultado) {
      console.log("  El módulo de analíticas está apagado en esta web o no hay lectura.");
      continue;
    }
    console.log(`  Hallazgos detectados: ${resultado.findings.length} · escritos: ${resultado.written} · resueltos: ${resultado.resolved}`);
    for (const f of resultado.findings) {
      console.log(`   - [${f.severity}] ${f.code} (${f.element}${f.elementName ? `, ${f.elementName}` : ""})`);
      console.log(`     ${f.detalle}`);
    }
    if (resultado.findings.length === 0) console.log("   (ningún hallazgo: nada que corregir)");
  }
  await closeDatabases();
}

await main();
