import { describe, expect, it } from "vitest";
import type { ConnectorRequest, ConnectorTransport } from "../connectors/connector";
import { issueWritePermit } from "../connectors/write-permit";
import { accionesGtm, type ContextoGtm } from "./gtm";
import { WriteDefinitivelyFailedError } from "./service";

const CONTEXTO: ContextoGtm = { contenedor: "accounts/1/containers/2", providerAccountId: "00000000-0000-4000-8000-0000000000bb", connectionId: "00000000-0000-4000-8000-0000000000cc" };
const scope = { workspaceId: "espacio-1", siteId: "sitio-1" };
const permit = issueWritePermit({ workspaceId: "espacio-1", actionId: "accion-1", platform: "gtm" });
const BASE = "https://tagmanager.googleapis.com/tagmanager/v2/accounts/1/containers/2";

function transporte(inicial: { viva: string; versiones: Record<string, { name: string; tags?: number; triggers?: number }> }, publicacion: { status?: number } = {}) {
  const estado = { viva: inicial.viva };
  const escrituras: ConnectorRequest[] = [];
  const fn: ConnectorTransport = async (peticion) => {
    if ((peticion.method ?? "GET") === "GET") {
      if (peticion.url.endsWith("/versions:live")) return { status: 200, headers: {}, body: JSON.stringify({ containerVersionId: estado.viva, name: `Versión ${estado.viva}` }) };
      const id = decodeURIComponent(peticion.url.split("/versions/")[1] ?? "");
      const version = inicial.versiones[id];
      if (!version) return { status: 200, headers: {}, body: "{}" };
      return { status: 200, headers: {}, body: JSON.stringify({ containerVersionId: id, name: version.name, tag: Array.from({ length: version.tags ?? 0 }, () => ({})), trigger: Array.from({ length: version.triggers ?? 0 }, () => ({})) }) };
    }
    escrituras.push(peticion);
    if (publicacion.status !== undefined) return { status: publicacion.status, headers: {}, body: JSON.stringify({ error: { code: publicacion.status } }) };
    estado.viva = decodeURIComponent(peticion.url.split("/versions/")[1]!.replace(":publish", ""));
    return { status: 200, headers: {}, body: JSON.stringify({ containerVersion: { containerVersionId: estado.viva } }) };
  };
  return { fn, escrituras, estado };
}

const acciones = (t: ReturnType<typeof transporte>, activo = true) => accionesGtm({ contexto: async () => CONTEXTO, autorizacion: async () => "Bearer token-google", transport: t.fn, isActive: () => activo });

describe("publicar una versión de GTM", () => {
  it("previsualizar dice qué versión está viva y qué etiquetas entran, sin escribir", async () => {
    const t = transporte({ viva: "5", versiones: { "7": { name: "Campaña verano", tags: 4, triggers: 2 } } });
    const estado = await acciones(t)["gtm:publicar_version"]!.previsualizar({ ...scope, target: "7", cambio: {} });
    expect(estado.antes).toMatchObject({ versionEnVivo: "5" });
    expect(estado.despues).toMatchObject({ version: "7", etiquetas: 4, activadores: 2 });
    expect(t.escrituras).toHaveLength(0);
  });

  it("aplicar publica y la verificación confirma la versión viva", async () => {
    const t = transporte({ viva: "5", versiones: { "7": { name: "Campaña verano" } } });
    const accion = acciones(t)["gtm:publicar_version"]!;
    await accion.escribir({ ...scope, target: "7", antes: {}, despues: { version: "7" }, permit });
    expect(t.escrituras).toHaveLength(1);
    expect(t.escrituras[0]!.url).toBe(`${BASE}/versions/7:publish`);
    expect(t.escrituras[0]!.method).toBe("POST");
    const { coincide, observado } = await accion.verificar({ ...scope, target: "7", despues: { version: "7" } });
    expect(observado).toMatchObject({ versionEnVivo: "7" });
    expect(coincide).toBe(true);
  });

  it("si la versión viva no es la publicada, no se da por bueno", async () => {
    const t = transporte({ viva: "5", versiones: { "7": { name: "Otra" } } });
    const { coincide } = await acciones(t)["gtm:publicar_version"]!.verificar({ ...scope, target: "7", despues: { version: "7" } });
    expect(coincide).toBe(false);
  });

  it("una versión que no existe no se publica", async () => {
    const t = transporte({ viva: "5", versiones: {} });
    await expect(acciones(t)["gtm:publicar_version"]!.previsualizar({ ...scope, target: "9", cambio: {} })).rejects.toBeInstanceOf(WriteDefinitivelyFailedError);
    expect(t.escrituras).toHaveLength(0);
  });

  it("un rechazo 4xx de GTM es definitivo: no se publica y no queda en duda", async () => {
    const t = transporte({ viva: "5", versiones: { "7": { name: "Campaña verano" } } }, { status: 403 });
    await expect(
      acciones(t)["gtm:publicar_version"]!.escribir({ ...scope, target: "7", antes: {}, despues: { version: "7" }, permit }),
    ).rejects.toMatchObject({ name: "WriteDefinitivelyFailedError", code: "gtm_permiso" });
    expect(t.escrituras).toHaveLength(1);
    expect(t.estado.viva).toBe("5");
  });

  it("un 5xx deja la duda: no es rechazo definitivo", async () => {
    const t = transporte({ viva: "5", versiones: { "7": { name: "Campaña verano" } } }, { status: 503 });
    await expect(
      acciones(t)["gtm:publicar_version"]!.escribir({ ...scope, target: "7", antes: {}, despues: { version: "7" }, permit }),
    ).rejects.toThrowError(/respuesta_503/);
  });

  it("con el módulo de analíticas apagado no se publica ni se previsualiza", async () => {
    const t = transporte({ viva: "5", versiones: { "7": { name: "Cualquiera" } } });
    await expect(acciones(t, false)["gtm:publicar_version"]!.previsualizar({ ...scope, target: "7", cambio: {} })).rejects.toMatchObject({ name: "ModuleDisabledError" });
    expect(t.escrituras).toHaveLength(0);
  });
});
