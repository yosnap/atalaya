import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { CredentialCipherError, keyVersionOf } from "../crypto/credential-cipher";
import { Keyring } from "../crypto/keyring";
import { ConnectionNotFoundError, SiteNotFoundError } from "./errors";
import { reencryptAll } from "./reencrypt";
import { connection } from "./schema/core";
import { closeDatabasesAfterAll, createWorkspace, expectPgError, ownerDb, testKeyring, uniqueDomain, webDb } from "./test/helpers";
import { forWorkspace } from "./workspace-data";

closeDatabasesAfterAll();

const SECRETO = '{"clientSecret":"valor-de-prueba-xyz"}';

async function crearConexion() {
  const espacio = await createWorkspace();
  const web = await espacio.sites.create({ name: "Web", domain: uniqueDomain() });
  const conexion = await espacio.connections.create({ siteId: web.id, source: "google_search_console", credentials: SECRETO });
  return { espacio, web, conexion };
}

const leerSellado = async (id: string) =>
  (await ownerDb().select({ valor: connection.credentialsEncrypted }).from(connection).where(eq(connection.id, id)))[0]!.valor!;

describe("conexiones y credenciales", () => {
  it("guarda las credenciales cifradas y las devuelve descifradas solo a petición", async () => {
    const { espacio, conexion } = await crearConexion();
    const sellado = await leerSellado(conexion.id);
    expect(sellado).toMatch(/^v1:/);
    expect(sellado).not.toContain("valor-de-prueba");
    expect(await espacio.connections.readCredentials(conexion.id)).toBe(SECRETO);
  });

  it("los valores devueltos por defecto no incluyen credenciales, ni cifradas", async () => {
    const { espacio, conexion } = await crearConexion();
    const sellado = await leerSellado(conexion.id);
    const [listada] = await espacio.connections.list();
    const textos = JSON.stringify([conexion, listada, await espacio.connections.get(conexion.id)]);
    expect(textos).not.toContain("valor-de-prueba");
    expect(textos).not.toContain(sellado);
    expect(listada).toMatchObject({ id: conexion.id, hasCredentials: true });
  });

  it("la base de datos rechaza texto en claro en las credenciales", async () => {
    const { espacio, web } = await crearConexion();
    await expect(
      ownerDb().execute(
        sql`insert into connection (workspace_id, site_id, source, credentials_encrypted)
            values (${espacio.workspaceId}, ${web.id}, 'otra_fuente', ${SECRETO})`,
      ),
    ).rejects.toThrow();
  });

  it("un texto cifrado movido a otra conexión no se descifra", async () => {
    const { espacio, web, conexion } = await crearConexion();
    const otra = await espacio.connections.create({ siteId: web.id, source: "otra_fuente", credentials: "otro-secreto" });
    await ownerDb().update(connection).set({ credentialsEncrypted: await leerSellado(conexion.id) }).where(eq(connection.id, otra.id));
    await expect(espacio.connections.readCredentials(otra.id)).rejects.toBeInstanceOf(CredentialCipherError);
    // La fila manipulada no se puede re-cifrar: se retira para no afectar a la prueba de rotación.
    await espacio.connections.remove(otra.id);
  });

  it("un texto cifrado movido a una web de otro espacio no se descifra", async () => {
    const { espacio, conexion } = await crearConexion();
    const ajeno = await createWorkspace();
    const webAjena = await ajeno.sites.create({ name: "Ajena", domain: uniqueDomain() });
    const destino = await ajeno.connections.create({ siteId: webAjena.id, source: "google_search_console", credentials: "x" });
    await ownerDb().update(connection).set({ credentialsEncrypted: await leerSellado(conexion.id) }).where(eq(connection.id, destino.id));
    await expect(ajeno.connections.readCredentials(destino.id)).rejects.toBeInstanceOf(CredentialCipherError);
    await ajeno.connections.remove(destino.id);
    // La original sigue intacta.
    expect(await espacio.connections.readCredentials(conexion.id)).toBe(SECRETO);
  });

  it("cada cifrado usa un nonce distinto", async () => {
    const { espacio, conexion } = await crearConexion();
    const antes = await leerSellado(conexion.id);
    await espacio.connections.replaceCredentials(conexion.id, SECRETO);
    const despues = await leerSellado(conexion.id);
    expect(despues.split(":")[1]).not.toBe(antes.split(":")[1]);
  });

  it("no ve ni modifica conexiones de otro espacio", async () => {
    const { conexion } = await crearConexion();
    const otro = await createWorkspace();
    expect(await otro.connections.get(conexion.id)).toBeUndefined();
    expect(await otro.connections.list()).toEqual([]);
    await expect(otro.connections.readCredentials(conexion.id)).rejects.toBeInstanceOf(ConnectionNotFoundError);
    await expect(otro.connections.setStatus(conexion.id, "revoked")).rejects.toBeInstanceOf(ConnectionNotFoundError);
    expect(await otro.connections.remove(conexion.id)).toBe(false);
  });

  it("la base de datos rechaza una conexión cuyo espacio no coincide con el de la web", async () => {
    const { web } = await crearConexion();
    const otro = await createWorkspace();
    await expectPgError(
      ownerDb().execute(
        sql`insert into connection (workspace_id, site_id, source) values (${otro.workspaceId}, ${web.id}, 'otra_fuente')`,
      ),
      "23503",
      "connection_site_fk",
    );
    await expect(otro.connections.create({ siteId: web.id, source: "otra_fuente" })).rejects.toBeInstanceOf(SiteNotFoundError);
  });
});

describe("rotación de la clave maestra", () => {
  it("re-cifra con la clave nueva, es idempotente y deja descifrar sin la clave antigua", async () => {
    const { espacio, conexion } = await crearConexion();
    const claveNueva = randomBytes(32);
    const antigua = testKeyring();
    const rotado = new Keyring(new Map([[1, antigua.get(1)!], [2, claveNueva]]), 2);

    const primera = await reencryptAll(ownerDb(), rotado);
    expect(primera.updated).toBeGreaterThanOrEqual(1);
    expect(keyVersionOf(await leerSellado(conexion.id))).toBe(2);

    const segunda = await reencryptAll(ownerDb(), rotado);
    expect(segunda.updated).toBe(0);

    const soloNueva = new Keyring(new Map([[2, claveNueva]]), 2);
    const conLlaveroNuevo = forWorkspace(webDb(), espacio.workspaceId, () => soloNueva);
    expect(await conLlaveroNuevo.connections.readCredentials(conexion.id)).toBe(SECRETO);

    // Se devuelve la base a la clave 1 para no afectar a otras pruebas del mismo fichero.
    await reencryptAll(ownerDb(), new Keyring(new Map([[1, antigua.get(1)!], [2, claveNueva]]), 1));
    expect(keyVersionOf(await leerSellado(conexion.id))).toBe(1);
  });
});
