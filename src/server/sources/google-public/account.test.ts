import { Writable } from "node:stream";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createRecordingTransport } from "../../connectors/recording-transport";
import { forWorkspace } from "../../db";
import { providerAccount } from "../../db/schema/accounts";
import { closeDatabasesAfterAll, testKeyring, webDb } from "../../db/test/helpers";
import { crearLogger } from "../../logger";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { getGoogleAccountState, getGooglePublicKey, GooglePublicKeyInvalidError, GooglePublicKeyTransientError, removeGoogleAccount, saveGoogleAccount } from "./account";

closeDatabasesAfterAll();

const CLAVE = "AIza-sy-test-clave-google-4f7a";
const OTRA = "AIza-sy-test-clave-google-8b2c";
/** La allowlist deja pasar CrUX; el transport de grabación empareja por `METODO host/ruta` sin consulta. */
const RUTA_CRUX = "POST chromeuxreport.googleapis.com/v1/records:queryRecord";

async function montar(fixture: { status?: number; body?: string } = { status: 200, body: "{}" }) {
  const s = await seedSpaceWithSite();
  const rec = createRecordingTransport({ [RUTA_CRUX]: fixture });
  const lineas: string[] = [];
  const logger = crearLogger({ level: "debug", destino: new Writable({ write(c, _e, cb) { lineas.push(String(c)); cb(); } }) });
  const deps = { db: webDb(), getData: (w: string) => forWorkspace(webDb(), w, testKeyring), transport: rec.transport, logger };
  return { ...s, rec, deps, lineas };
}

describe("cuenta de Google (APIs públicas)", () => {
  it("verifica contra CrUX, guarda la clave cifrada y no sale en claro en el estado, la fila ni los logs", async () => {
    const s = await montar();
    const estado = await saveGoogleAccount(s.deps, { workspaceId: s.workspaceId, apiKey: CLAVE });
    expect(estado).toMatchObject({ configurada: true, enabled: true, status: "activa" });
    expect(estado.verificadaEl).toBeTruthy();
    expect(s.rec.count(RUTA_CRUX)).toBe(1);
    const [fila] = await webDb().select().from(providerAccount).where(eq(providerAccount.workspaceId, s.workspaceId));
    expect(fila!.credentialsEncrypted).toBeTruthy();
    for (const texto of [JSON.stringify(estado), JSON.stringify(fila), s.lineas.join("")]) {
      expect(texto).not.toContain(CLAVE);
    }
    // Y se recupera descifrada para las lecturas.
    expect(await getGooglePublicKey(s.deps, s.workspaceId)).toBe(CLAVE);
  });

  it("con una clave inválida (400) no guarda nada y el error no lleva la clave", async () => {
    const s = await montar({ status: 400, body: JSON.stringify({ error: { code: 400, message: "API key not valid" } }) });
    const e = await saveGoogleAccount(s.deps, { workspaceId: s.workspaceId, apiKey: CLAVE }).catch((x: Error) => x);
    expect(e).toBeInstanceOf(GooglePublicKeyInvalidError);
    expect((e as Error).message).not.toContain(CLAVE);
    expect((await getGoogleAccountState(s.deps, s.workspaceId)).configurada).toBe(false);
    expect(s.lineas.join("")).not.toContain(CLAVE);
  });

  it("un 404 del origen (sin datos de campo) también valida la clave", async () => {
    const s = await montar({ status: 404, body: "{}" });
    const estado = await saveGoogleAccount(s.deps, { workspaceId: s.workspaceId, apiKey: CLAVE });
    expect(estado.configurada).toBe(true);
  });

  it("con un fallo transitorio (5xx) no guarda nada", async () => {
    const s = await montar({ status: 500, body: "boom" });
    const e = await saveGoogleAccount(s.deps, { workspaceId: s.workspaceId, apiKey: CLAVE }).catch((x: Error) => x);
    expect(e).toBeInstanceOf(GooglePublicKeyTransientError);
    expect((await getGoogleAccountState(s.deps, s.workspaceId)).configurada).toBe(false);
  });

  it("una clave vacía o de solo espacios se rechaza sin salir a la red", async () => {
    const s = await montar();
    for (const mala of ["", "   "]) {
      const e = await saveGoogleAccount(s.deps, { workspaceId: s.workspaceId, apiKey: mala }).catch((x: Error) => x);
      expect(e).toBeInstanceOf(Error);
    }
    expect(s.rec.count(RUTA_CRUX)).toBe(0);
  });

  it("sin cuenta no hay clave que leer", async () => {
    const s = await montar();
    expect(await getGooglePublicKey(s.deps, s.workspaceId)).toBeUndefined();
    expect((await getGoogleAccountState(s.deps, s.workspaceId)).configurada).toBe(false);
  });

  it("quitar revoca: la fila se queda para el rastro pero la clave deja de leerse", async () => {
    const s = await montar();
    await saveGoogleAccount(s.deps, { workspaceId: s.workspaceId, apiKey: CLAVE });
    await removeGoogleAccount(s.deps, s.workspaceId);
    expect(await getGooglePublicKey(s.deps, s.workspaceId)).toBeUndefined();
    expect((await getGoogleAccountState(s.deps, s.workspaceId)).configurada).toBe(false);
    const filas = await webDb().select().from(providerAccount).where(eq(providerAccount.workspaceId, s.workspaceId));
    expect(filas).toHaveLength(1);
  });

  it("cambiar la clave sustituye la anterior sin duplicar la cuenta", async () => {
    const s = await montar();
    await saveGoogleAccount(s.deps, { workspaceId: s.workspaceId, apiKey: CLAVE });
    await saveGoogleAccount(s.deps, { workspaceId: s.workspaceId, apiKey: OTRA });
    const filas = await webDb().select().from(providerAccount).where(eq(providerAccount.workspaceId, s.workspaceId));
    expect(filas).toHaveLength(1);
    expect(await getGooglePublicKey(s.deps, s.workspaceId)).toBe(OTRA);
  });
});