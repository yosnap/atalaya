import { parseArgs } from "node:util";
import { closeDatabases, getAuthDatabase } from "../src/server/db";
import { getLogger } from "../src/server/logger";
import { KeyPermissionError } from "../src/server/auth/api-keys";
import {
  issueKeyForOwner,
  KeyCommandError,
  listKeysForOwner,
  parseExpiry,
  parseScopes,
  revokeKeyForOwner,
} from "../src/server/auth/key-commands";

/**
 * Gestión de claves de espacio sin interfaz: `issue`, `revoke` y `list`. Nada de lo que recibe es un
 * secreto (correo, nombre, alcances, identificador). La clave emitida se escribe una sola vez por la
 * salida estándar, en su propia línea, y no pasa por el logger.
 */
const USO = `Uso:
  bun run auth:issue-key  --correo <correo> --nombre <nombre> --alcances <lectura,escritura:nucleo,...> [--caduca <fecha ISO>]
  bun run auth:list-keys  --correo <correo>
  bun run auth:revoke-key --correo <correo> --clave <identificador o prefijo atl_xxxx>`;

const fecha = (valor: Date | null) => (valor ? valor.toISOString() : "-");

async function main(): Promise<void> {
  const [orden, ...resto] = process.argv.slice(2);
  const { values } = parseArgs({
    args: resto,
    options: {
      correo: { type: "string" },
      nombre: { type: "string" },
      alcances: { type: "string" },
      caduca: { type: "string" },
      clave: { type: "string" },
    },
    strict: true,
  });
  const db = getAuthDatabase();
  const correo = values.correo ?? "";

  if (orden === "issue") {
    const emitida = await issueKeyForOwner(db, {
      email: correo,
      name: values.nombre ?? "",
      scopes: parseScopes(values.alcances ?? ""),
      expiresAt: parseExpiry(values.caduca),
    });
    console.log(`Clave emitida (${emitida.prefix}…, id ${emitida.id}). Cópiala ahora: no se vuelve a mostrar.`);
    console.log(emitida.key);
  } else if (orden === "list") {
    const claves = await listKeysForOwner(db, correo);
    if (claves.length === 0) console.log("El espacio no tiene claves.");
    for (const c of claves) {
      const estado = c.revokedAt ? `revocada ${fecha(c.revokedAt)}` : c.expiresAt && c.expiresAt <= new Date() ? "caducada" : "activa";
      console.log([c.prefix, c.id, JSON.stringify(c.name), c.scopes.join(","), `creada ${fecha(c.createdAt)}`, `caduca ${fecha(c.expiresAt)}`, `último uso ${fecha(c.lastUsedAt)}`, estado].join("\t"));
    }
  } else if (orden === "revoke") {
    const revocada = await revokeKeyForOwner(db, { email: correo, ref: values.clave ?? "" });
    console.log(`Clave revocada (${revocada.prefix}…, id ${revocada.id}). Las peticiones con ella darán 401.`);
  } else {
    throw new KeyCommandError(USO);
  }
}

try {
  await main();
} catch (error) {
  if (error instanceof KeyCommandError || error instanceof KeyPermissionError) console.error(error.message);
  else if (error instanceof TypeError && "code" in error) console.error(`Argumentos no válidos: ${error.message}\n${USO}`);
  else {
    getLogger().error({ evento: "claves.comando_fallido", orden: process.argv[2], err: error }, "Ha fallado un comando de claves");
    console.error("No se pudo completar la operación. Revisa la conexión a la base de datos y los logs del servicio.");
  }
  process.exitCode = 1;
} finally {
  await closeDatabases();
}
