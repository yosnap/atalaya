import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { forWorkspace } from "../db";
import { workspaceApiKey } from "../db/schema/access";
import { requireScope, authenticateApiKey } from "./api-key-auth";
import { generateApiKey, hashApiKey } from "./api-key-format";
import { ApiKeyNotFoundError, KeyPermissionError, issueApiKey, listApiKeys, revokeApiKey } from "./api-keys";
import { captureLogger, closeDatabasesAfterAll, ownerDb, resetAccessState, seedMember, webDb } from "./test/helpers";

closeDatabasesAfterAll();
beforeEach(resetAccessState);

const workspaceOf = (id: string) => forWorkspace(webDb(), id);
const bearer = (clave: string) => new Headers({ authorization: `Bearer ${clave}` });

describe("emisión y revocación", () => {
  it("guarda solo el hash y el prefijo de 8 caracteres, y devuelve la clave completa una vez", async () => {
    const { userId, workspaceId } = await seedMember("owner");
    const emitida = await issueApiKey(workspaceOf(workspaceId), userId, { name: "Integración", scopes: ["lectura"] });
    expect(emitida.key).toMatch(/^atl_[A-Za-z0-9_-]{43}$/);

    const [fila] = await ownerDb().select().from(workspaceApiKey).where(eq(workspaceApiKey.id, emitida.id));
    expect(fila?.keyHash).toBe(hashApiKey(emitida.key));
    expect(fila?.prefix).toBe(emitida.key.slice(0, 8));
    expect(JSON.stringify(fila)).not.toContain(emitida.key);

    const listadas = await listApiKeys(workspaceOf(workspaceId), userId);
    expect(JSON.stringify(listadas)).not.toContain(emitida.key);
    expect(listadas[0]).not.toHaveProperty("key");
    expect(listadas[0]).not.toHaveProperty("keyHash");
  });

  it.each(["owner", "admin"] as const)("el rol %s puede emitir y revocar", async (rol) => {
    const { userId, workspaceId } = await seedMember(rol);
    const espacio = workspaceOf(workspaceId);
    const emitida = await issueApiKey(espacio, userId, { name: "Clave", scopes: ["lectura", "escritura:nucleo"] });
    await revokeApiKey(espacio, userId, emitida.id);
    const [fila] = await ownerDb().select().from(workspaceApiKey).where(eq(workspaceApiKey.id, emitida.id));
    expect(fila?.revokedAt).toBeInstanceOf(Date);
  });

  it("un miembro no puede emitir ni revocar", async () => {
    const propietario = await seedMember("owner");
    const miembro = await seedMember("member", propietario.workspaceId);
    const espacio = workspaceOf(propietario.workspaceId);
    await expect(issueApiKey(espacio, miembro.userId, { name: "Clave", scopes: ["lectura"] })).rejects.toBeInstanceOf(KeyPermissionError);
    const emitida = await issueApiKey(espacio, propietario.userId, { name: "Clave", scopes: ["lectura"] });
    await expect(revokeApiKey(espacio, miembro.userId, emitida.id)).rejects.toBeInstanceOf(KeyPermissionError);
  });

  it("quien no es miembro del espacio tampoco puede", async () => {
    const dentro = await seedMember("owner");
    const fuera = await seedMember("owner");
    await expect(issueApiKey(workspaceOf(dentro.workspaceId), fuera.userId, { name: "Clave", scopes: ["lectura"] })).rejects.toBeInstanceOf(KeyPermissionError);
  });

  it("no revoca una clave de otro espacio", async () => {
    const a = await seedMember("owner");
    const b = await seedMember("owner");
    const deA = await issueApiKey(workspaceOf(a.workspaceId), a.userId, { name: "Clave", scopes: ["lectura"] });
    await expect(revokeApiKey(workspaceOf(b.workspaceId), b.userId, deA.id)).rejects.toBeInstanceOf(ApiKeyNotFoundError);
  });

  it("valida el nombre y los alcances", async () => {
    const { userId, workspaceId } = await seedMember("owner");
    const espacio = workspaceOf(workspaceId);
    await expect(issueApiKey(espacio, userId, { name: "  ", scopes: ["lectura"] })).rejects.toThrow();
    await expect(issueApiKey(espacio, userId, { name: "Clave", scopes: [] })).rejects.toThrow();
    await expect(issueApiKey(espacio, userId, { name: "Clave", scopes: ["root"] as never })).rejects.toThrow();
  });
});

describe("autenticación de la clave", () => {
  async function emitir(scopes: Parameters<typeof issueApiKey>[2]["scopes"] = ["lectura"]) {
    const propietario = await seedMember("owner");
    const emitida = await issueApiKey(workspaceOf(propietario.workspaceId), propietario.userId, { name: "Clave", scopes });
    return { ...propietario, emitida };
  }
  const auth = (headers: Headers, logger = captureLogger().logger) =>
    authenticateApiKey({ headers, route: "GET /api/v1/sites" }, { db: webDb(), logger });

  it("resuelve el espacio y los alcances solo desde la clave", async () => {
    const a = await emitir(["lectura", "escritura:seo"]);
    const b = await emitir(["lectura"]);
    const resultadoA = await auth(bearer(a.emitida.key));
    expect(resultadoA).toMatchObject({ ok: true, workspaceId: a.workspaceId, scopes: ["lectura", "escritura:seo"], keyId: a.emitida.id });
    // Otras cabeceras no cambian el espacio: la clave de B sigue siendo de B.
    const resultadoB = await authenticateApiKey(
      { headers: new Headers({ authorization: `Bearer ${b.emitida.key}`, "x-workspace-id": a.workspaceId }), route: "GET /api/v1/sites" },
      { db: webDb(), logger: captureLogger().logger },
    );
    expect(resultadoB).toMatchObject({ ok: true, workspaceId: b.workspaceId });
  });

  it("rechaza una clave revocada con un mensaje concreto", async () => {
    const a = await emitir();
    await revokeApiKey(workspaceOf(a.workspaceId), a.userId, a.emitida.id);
    const resultado = await auth(bearer(a.emitida.key));
    expect(resultado).toMatchObject({ ok: false, status: 401, cause: "revocada" });
    expect(resultado.ok === false && resultado.message).toContain("revocada");
  });

  it("rechaza una clave caducada", async () => {
    const a = await emitir();
    await ownerDb().update(workspaceApiKey).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(workspaceApiKey.id, a.emitida.id));
    expect(await auth(bearer(a.emitida.key))).toMatchObject({ ok: false, cause: "caducada" });
  });

  it("rechaza una clave inexistente, mal formada o ausente", async () => {
    expect(await auth(bearer(generateApiKey().key))).toMatchObject({ ok: false, status: 401, cause: "desconocida" });
    expect(await auth(bearer("atl_corta"))).toMatchObject({ ok: false, cause: "formato-invalido" });
    expect(await auth(bearer("no-es-una-clave"))).toMatchObject({ ok: false, cause: "formato-invalido" });
    expect(await auth(new Headers())).toMatchObject({ ok: false, cause: "sin-cabecera" });
    expect(await auth(new Headers({ authorization: `Basic ${generateApiKey().key}` }))).toMatchObject({ ok: false, cause: "esquema-no-bearer" });
  });

  it("no acepta la clave por la URL ni por otra cabecera", async () => {
    const a = await emitir();
    expect(await auth(new Headers({ "x-api-key": a.emitida.key }))).toMatchObject({ ok: false, cause: "sin-cabecera" });
  });

  it("anota el último uso como mucho una vez por minuto", async () => {
    const a = await emitir();
    await auth(bearer(a.emitida.key));
    const [primera] = await ownerDb().select().from(workspaceApiKey).where(eq(workspaceApiKey.id, a.emitida.id));
    expect(primera?.lastUsedAt).toBeInstanceOf(Date);
    await auth(bearer(a.emitida.key));
    const [segunda] = await ownerDb().select().from(workspaceApiKey).where(eq(workspaceApiKey.id, a.emitida.id));
    expect(segunda?.lastUsedAt?.getTime()).toBe(primera?.lastUsedAt?.getTime());
  });

  it("devuelve 403 cuando la clave no tiene el alcance requerido", async () => {
    const a = await emitir(["lectura"]);
    const concedido = await auth(bearer(a.emitida.key));
    if (!concedido.ok) throw new Error("la clave debía autenticarse");
    expect(requireScope(concedido, "lectura", "GET /api/v1/sites", captureLogger().logger)).toEqual({ ok: true });
    expect(requireScope(concedido, "escritura:nucleo", "POST /api/v1/sites", captureLogger().logger)).toMatchObject({ ok: false, status: 403 });
  });
});

describe("registro de rechazos", () => {
  it("ninguna clave aparece en el log, ni en rechazos, emisión, revocación o uso", async () => {
    const { logger, lines } = captureLogger();
    const propietario = await seedMember("owner");
    const espacio = workspaceOf(propietario.workspaceId);
    const emitida = await issueApiKey(espacio, propietario.userId, { name: "Clave", scopes: ["lectura"] });
    const otra = generateApiKey().key;

    await authenticateApiKey({ headers: bearer(emitida.key), route: "GET /api/v1/sites" }, { db: webDb(), logger });
    await authenticateApiKey({ headers: bearer(otra), route: "GET /api/v1/sites", ip: "203.0.113.9" }, { db: webDb(), logger });
    await authenticateApiKey({ headers: bearer("atl_mal"), route: "GET /api/v1/sites" }, { db: webDb(), logger });
    await revokeApiKey(espacio, propietario.userId, emitida.id);
    await authenticateApiKey({ headers: bearer(emitida.key), route: "GET /api/v1/sites" }, { db: webDb(), logger });

    const salida = lines().join("");
    expect(salida).toContain("claves.rechazo");
    for (const secreto of [emitida.key, otra, emitida.key.slice(4), hashApiKey(emitida.key)]) {
      expect(salida).not.toContain(secreto);
    }
  });

  it("cada rechazo lleva ruta, causa y, cuando se conoce, la clave y el espacio", async () => {
    const { logger, lines } = captureLogger();
    const propietario = await seedMember("owner");
    const emitida = await issueApiKey(workspaceOf(propietario.workspaceId), propietario.userId, { name: "Clave", scopes: ["lectura"] });
    await revokeApiKey(workspaceOf(propietario.workspaceId), propietario.userId, emitida.id);
    await authenticateApiKey({ headers: bearer(emitida.key), route: "GET /api/v1/sites" }, { db: webDb(), logger });
    const registro = lines().map((l) => JSON.parse(l) as Record<string, unknown>).find((l) => l.evento === "claves.rechazo");
    expect(registro).toMatchObject({ level: 40, ruta: "GET /api/v1/sites", causa: "revocada", claveId: emitida.id, espacio: propietario.workspaceId });
  });
});
