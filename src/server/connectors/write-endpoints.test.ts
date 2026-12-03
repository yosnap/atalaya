import { describe, expect, it } from "vitest";
import { findReadEndpoint, READ_ENDPOINTS, withReadAllowlist } from "./read-endpoints";
import { findWriteEndpoint, WRITE_ENDPOINTS, WRITE_METHODS, withWriteAllowlist, WriteEndpointNotAllowedError } from "./write-endpoints";
import { issueWritePermit, WritePermitRequiredError } from "./write-permit";
import type { ConnectorRequest, ConnectorTransport } from "./connector";

/** Transporte que solo apunta lo que le llega: ninguna prueba de este fichero sale a la red. */
function transporte() {
  const salidas: ConnectorRequest[] = [];
  const fn: ConnectorTransport = async (peticion) => {
    salidas.push(peticion);
    return { status: 200, headers: {}, body: "{}" };
  };
  return { fn, salidas };
}

const permiso = (platform = "google_ads") => issueWritePermit({ workspaceId: "espacio-1", actionId: "accion-1", platform });

describe("lista cerrada de escritura", () => {
  it("ninguna entrada usa un método destructivo", () => {
    expect(WRITE_METHODS).not.toContain("DELETE");
    for (const e of WRITE_ENDPOINTS) expect(WRITE_METHODS).toContain(e.method);
  });

  it("solo sale por HTTPS, sin puerto, sin credenciales y sin fragmento", () => {
    for (const e of WRITE_ENDPOINTS) {
      const url = new URL(`https://${e.host}${e.example}`);
      expect(url.protocol, e.id).toBe("https:");
      expect(url.port, e.id).toBe("");
      expect(findWriteEndpoint({ url: url.toString(), method: e.method }), e.id).toBe(e);
    }
  });

  it("ninguna ruta de escritura está también en la lista de lectura", () => {
    for (const e of WRITE_ENDPOINTS) {
      const url = `https://${e.host}${e.example}`;
      expect(findReadEndpoint({ url, method: e.method as never }), `${e.id} también es lectura`).toBeUndefined();
    }
  });

  it("el transporte de lectura no deja pasar una escritura", async () => {
    const t = transporte();
    const leer = withReadAllowlist(t.fn);
    for (const e of WRITE_ENDPOINTS) {
      await expect(leer({ url: `https://${e.host}${e.example}`, method: e.method as never }), e.id).rejects.toMatchObject({ name: "EndpointNotAllowedError" });
    }
    expect(t.salidas).toHaveLength(0);
  });

  it("rechaza otros hosts, otras rutas y otros métodos antes de tocar la red", async () => {
    const t = transporte();
    const escribir = withWriteAllowlist(t.fn);
    const casos = [
      { url: "https://api.ejemplo.com/v1/campaigns:mutate", method: "POST" as const },
      { url: `https://${WRITE_ENDPOINTS[0]!.host}/v99/customers/1234567890/campaigns:mutate`, method: "POST" as const },
      { url: "http://admanager.googleapis.com/v23/customers/1234567890/campaigns:mutate", method: "POST" as const },
      { url: "https://admanager.googleapis.com:8443/v23/customers/1234567890/campaigns:mutate", method: "POST" as const },
      { url: "https://usuario:clave@admanager.googleapis.com/v23/customers/1234567890/campaigns:mutate", method: "POST" as const },
    ];
    for (const caso of casos) {
      await expect(escribir({ ...caso, writePermit: permiso() }), JSON.stringify(caso.url)).rejects.toBeInstanceOf(WriteEndpointNotAllowedError);
    }
    expect(t.salidas).toHaveLength(0);
  });

  it("sin permiso emitido tras confirmar no sale nada, aunque la ruta sea válida", async () => {
    const t = transporte();
    const escribir = withWriteAllowlist(t.fn);
    const peticion = { url: `https://${WRITE_ENDPOINTS[0]!.host}${WRITE_ENDPOINTS[0]!.example}`, method: "POST" as const };
    await expect(escribir(peticion)).rejects.toBeInstanceOf(WritePermitRequiredError);
    // Un objeto con la misma forma no vale: solo pasa lo emitido por el servicio.
    await expect(escribir({ ...peticion, writePermit: { workspaceId: "espacio-1", actionId: "x", platform: "google_ads" } as never })).rejects.toBeInstanceOf(WritePermitRequiredError);
    expect(t.salidas).toHaveLength(0);
  });

  it("con permiso, aplica los límites de la entrada y no reintenta", async () => {
    const t = transporte();
    const escribir = withWriteAllowlist(t.fn);
    const e = WRITE_ENDPOINTS[0]!;
    await escribir({ url: `https://${e.host}${e.example}`, method: "POST", body: "{}", writePermit: permiso() });
    expect(t.salidas).toHaveLength(1);
    expect(t.salidas[0]).toMatchObject({ timeoutMs: e.timeoutMs, maxBytes: e.maxBytes });
  });

  it("cada entrada declara una acción y una plataforma del registro cerrado", () => {
    const acciones = new Set(["pausar", "reactivar", "presupuesto", "publicar_version"]);
    const plataformas = new Set(["google_ads", "meta", "gtm"]);
    for (const e of WRITE_ENDPOINTS) {
      expect(acciones).toContain(e.action);
      expect(plataformas).toContain(e.platform);
    }
  });

  it("no hay ninguna ruta de borrado entre las lecturas ni entre las escrituras", () => {
    const destructivas = /\b(delete|remove|purge|destroy)\b/i;
    for (const e of [...READ_ENDPOINTS, ...WRITE_ENDPOINTS]) expect(e.path.source, e.id).not.toMatch(destructivas);
  });
});
