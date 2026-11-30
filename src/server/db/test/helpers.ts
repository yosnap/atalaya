import { randomUUID } from "node:crypto";
import { afterAll, expect } from "vitest";
import { Keyring } from "../../crypto/keyring";
import { closeDatabases, getDatabase } from "../connection";
import { findPgError } from "../errors";
import { organization } from "../schema/auth";
import { forWorkspace, type WorkspaceData } from "../workspace-data";

/** Conexiones de prueba con los tres roles reales sobre la base `atalaya_test`. */
export const webDb = () => getDatabase("web");
export const workerDb = () => getDatabase("worker");
export const ownerDb = () => getDatabase("owner");

/** Cierra los pools al terminar el fichero de pruebas. */
export function closeDatabasesAfterAll(): void {
  afterAll(async () => {
    await closeDatabases();
  });
}

export const testKeyring = () => Keyring.fromEnv();

/** Crea un espacio de trabajo (organización) con identificador único y devuelve el acceso a sus datos. */
export async function createWorkspace(): Promise<WorkspaceData> {
  const id = `espacio-${randomUUID()}`;
  await ownerDb().insert(organization).values({ id, name: id, slug: id, createdAt: new Date() });
  return forWorkspace(webDb(), id, testKeyring);
}

let contador = 0;
/** Dominio válido y único para cada llamada. */
export const uniqueDomain = () => `web-${Date.now().toString(36)}-${contador++}.ejemplo.com`;

/** Espera que la consulta falle en Postgres con el código (y, si se indica, la restricción) dados. */
export async function expectPgError(consulta: PromiseLike<unknown>, code: string, constraint?: string): Promise<void> {
  const error = await Promise.resolve(consulta).then(
    () => undefined,
    (fallo: unknown) => fallo ?? new Error("fallo sin detalle"),
  );
  if (error === undefined) throw new Error("La consulta debía fallar y se completó.");
  const pgError = findPgError(error) as ({ code: string; constraint?: string }) | undefined;
  if (!pgError) throw new Error("El fallo no procede de Postgres", { cause: error });
  expect(pgError.code).toBe(code);
  if (constraint) expect(pgError.constraint).toBe(constraint);
}
