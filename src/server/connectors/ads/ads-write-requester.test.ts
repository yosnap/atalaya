import { describe, expect, it } from "vitest";
import type { ConnectorRequest, ConnectorTransport } from "../connector";
import { issueWritePermit } from "../write-permit";
import { WriteEndpointNotAllowedError } from "../write-endpoints";
import { AdsWriteRejectedError, clasificarErrorEscritura, createAdsWriteRequester } from "./ads-write-requester";
import { GOOGLE_ADS_API_VERSION, GOOGLE_ADS_HOST, META_GRAPH_API_VERSION, META_GRAPH_HOST } from "./constants";

const GOOGLE = { platform: "google_ads" as const, accessToken: "token-acceso", developerToken: "token-desarrollador", loginCustomerId: "111" };
const META = { platform: "meta_ads" as const, accessToken: "token-meta" };
const scope = { workspaceId: "espacio-1", siteId: "00000000-0000-4000-8000-000000000001" };
const permit = issueWritePermit({ workspaceId: "espacio-1", actionId: "accion-1", platform: "google_ads" });

function transporte(status = 200, cuerpo = "{}") {
  const salidas: ConnectorRequest[] = [];
  const fn: ConnectorTransport = async (peticion) => {
    salidas.push(peticion);
    return { status, headers: {}, body: cuerpo };
  };
  return { fn, salidas };
}

const mutateUrl = `https://${GOOGLE_ADS_HOST}/${GOOGLE_ADS_API_VERSION}/customers/1234567890/campaigns:mutate`;
const metaUrl = `https://${META_GRAPH_HOST}/${META_GRAPH_API_VERSION}/1234567890`;

describe("requester de escritura de anuncios", () => {
  it("manda la credencial en cabeceras y el permiso por la lista cerrada", async () => {
    const t = transporte();
    const escribir = createAdsWriteRequester({ transport: t.fn, isActive: () => true });
    await escribir(scope, GOOGLE, { url: mutateUrl, method: "POST", body: JSON.stringify({ operations: [] }), permit });
    expect(t.salidas).toHaveLength(1);
    expect(t.salidas[0]!.headers).toMatchObject({ authorization: "Bearer token-acceso", "developer-token": "token-desarrollador", "login-customer-id": "111", "content-type": "application/json" });
    expect(t.salidas[0]!.method).toBe("POST");
    expect(t.salidas[0]!.writePermit).toBe(permit);
  });

  it("no deja escribir fuera de la lista cerrada", async () => {
    const t = transporte();
    const escribir = createAdsWriteRequester({ transport: t.fn, isActive: () => true });
    await expect(escribir(scope, GOOGLE, { url: `https://${GOOGLE_ADS_HOST}/${GOOGLE_ADS_API_VERSION}/customers/1234567890/campaigns:remove`, method: "POST", body: "{}", permit })).rejects.toBeInstanceOf(WriteEndpointNotAllowedError);
    expect(t.salidas).toHaveLength(0);
  });

  it("exige permiso del mismo espacio", async () => {
    const t = transporte();
    const escribir = createAdsWriteRequester({ transport: t.fn, isActive: () => true });
    const ajeno = issueWritePermit({ workspaceId: "espacio-2", actionId: "x", platform: "google_ads" });
    await expect(escribir(scope, GOOGLE, { url: mutateUrl, method: "POST", body: "{}", permit: ajeno })).rejects.toMatchObject({ name: "WritePermitRequiredError" });
    expect(t.salidas).toHaveLength(0);
  });

  it("con el módulo apagado no sale nada", async () => {
    const t = transporte();
    const escribir = createAdsWriteRequester({ transport: t.fn, isActive: () => false });
    await expect(escribir(scope, GOOGLE, { url: mutateUrl, method: "POST", body: "{}", permit })).rejects.toMatchObject({ name: "ModuleDisabledError" });
    expect(t.salidas).toHaveLength(0);
  });

  it("un 4xx es rechazo definitivo y un 5xx queda ambiguo", async () => {
    const escribirCon = (status: number) => createAdsWriteRequester({ transport: transporte(status).fn, isActive: () => true });
    await expect(escribirCon(403)(scope, GOOGLE, { url: mutateUrl, method: "POST", body: "{}", permit })).rejects.toBeInstanceOf(AdsWriteRejectedError);
    await expect(escribirCon(400)(scope, GOOGLE, { url: mutateUrl, method: "POST", body: "{}", permit })).rejects.toMatchObject({ code: "rechazado" });
    await expect(escribirCon(429)(scope, GOOGLE, { url: mutateUrl, method: "POST", body: "{}", permit })).rejects.toMatchObject({ code: "cuota" });
    // 5xx: no se sabe si se aplicó, así que no es un rechazo definitivo.
    await expect(escribirCon(503)(scope, GOOGLE, { url: mutateUrl, method: "POST", body: "{}", permit })).rejects.not.toBeInstanceOf(AdsWriteRejectedError);
  });

  it("clasifica los códigos con el criterio del servicio", () => {
    expect(clasificarErrorEscritura(401)?.code).toBe("auth");
    expect(clasificarErrorEscritura(404)?.code).toBe("no_encontrada");
    expect(clasificarErrorEscritura(409)?.code).toBe("conflicto");
    expect(clasificarErrorEscritura(418)?.code).toBe("rechazado");
    expect(clasificarErrorEscritura(500)).toBeUndefined();
    expect(clasificarErrorEscritura(504)).toBeUndefined();
  });

  it("Meta escribe al nodo de la campaña con su credencial", async () => {
    const t = transporte(200, JSON.stringify({ success: true }));
    const escribir = createAdsWriteRequester({ transport: t.fn, isActive: () => true });
    const permisoMeta = issueWritePermit({ workspaceId: "espacio-1", actionId: "accion-2", platform: "meta" });
    const cuerpo = await escribir(scope, META, { url: metaUrl, method: "POST", body: JSON.stringify({ status: "PAUSED" }), permit: permisoMeta });
    expect(cuerpo).toEqual({ success: true });
    expect(t.salidas[0]!.headers?.authorization).toBe("Bearer token-meta");
  });
});
