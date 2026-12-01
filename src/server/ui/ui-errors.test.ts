import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ApiKeyNotFoundError, KeyPermissionError } from "../auth/api-keys";
import { ExternalRefTakenError, SiteDomainTakenError, SiteNotFoundError } from "../db";
import { siteInputSchema } from "../../shared/site-schema";
import { ModuleDisabledError } from "../connectors/connector";
import { AuthExpiredError } from "../connectors/source-reader";
import { GoogleResourceError } from "../sources/google/resources";
import { SesionCaducadaError, mapUiError } from "./ui-errors";

describe("mapeo de errores de la interfaz", () => {
  it("sesión caducada", () => {
    const { error, nivel } = mapUiError(new SesionCaducadaError());
    expect(error.code).toBe("sesion_caducada");
    expect(nivel).toBe("warn");
  });

  it("validación del esquema de webs: mensaje junto al campo", () => {
    const resultado = siteInputSchema.safeParse({ name: "  ", domain: "http://" });
    if (resultado.success) throw new Error("debía fallar");
    const { error } = mapUiError(resultado.error);
    expect(error.code).toBe("validacion");
    expect(error.fields?.name?.[0]).toMatch(/nombre/i);
    expect(Object.keys(error.fields ?? {})).toContain("domain");
  });

  it("agrupa bajo el campo raíz las incidencias de rutas anidadas", () => {
    const esquema = z.object({ scopes: z.array(z.string()).min(1, "Indica al menos un alcance.") });
    const resultado = esquema.safeParse({ scopes: [] });
    if (resultado.success) throw new Error("debía fallar");
    expect(mapUiError(resultado.error).error.fields).toEqual({ scopes: ["Indica al menos un alcance."] });
  });

  it("dominio duplicado: se muestra en el campo del dominio", () => {
    const { error } = mapUiError(new SiteDomainTakenError("ejemplo.com"));
    expect(error.code).toBe("dominio_duplicado");
    expect(error.fields?.domain?.[0]).toContain("ejemplo.com");
  });

  it("referencia externa repetida", () => {
    expect(mapUiError(new ExternalRefTakenError()).error.code).toBe("referencia_duplicada");
  });

  it("sin permiso para gestionar claves", () => {
    expect(mapUiError(new KeyPermissionError()).error.code).toBe("sin_permiso");
  });

  it("elementos que ya no existen", () => {
    expect(mapUiError(new ApiKeyNotFoundError()).error.code).toBe("no_encontrada");
    expect(mapUiError(new SiteNotFoundError()).error.code).toBe("no_encontrada");
  });

  it("recursos de Google: avisos concretos sin detalle de Google", () => {
    expect(mapUiError(new GoogleResourceError("scope_insuficiente", "Falta permiso.")).error).toMatchObject({ code: "validacion", message: "Falta permiso." });
    expect(mapUiError(new ModuleDisabledError("analiticas")).error.message).toMatch(/apagado/);
    expect(mapUiError(new AuthExpiredError("cuerpo con secreto", 403)).error.message).not.toContain("secreto");
  });

  it("un fallo inesperado no filtra su detalle técnico", () => {
    const { error, nivel } = mapUiError(new Error("connection refused postgres://usuario@host/base"));
    expect(error.code).toBe("interno");
    expect(nivel).toBe("error");
    expect(error.message).not.toContain("postgres");
  });
});
