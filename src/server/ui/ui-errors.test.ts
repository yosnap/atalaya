import { describe, expect, it } from "vitest";
import { cuentaDataforseoLista, DataforseoAccountRequiredError, type DataforseoAccountState } from "../sources/dataforseo/account";
import { z } from "zod";
import { ApiKeyNotFoundError, KeyPermissionError } from "../auth/api-keys";
import { ExternalRefTakenError, SiteDomainTakenError, SiteNotFoundError } from "../db";
import { siteInputSchema } from "../../shared/site-schema";
import { ModuleDisabledError } from "../connectors/connector";
import { AuthExpiredError } from "../connectors/source-reader";
import { GoogleResourceError } from "../sources/google/resources";
import { SesionCaducadaError, mapUiError } from "./ui-errors";
import { AccountChangedError, PendingActionNotFoundError, SnapshotChangedError } from "../db/repositories/writes";
import { GeoPreguntaInvalidaError } from "../db/repositories/seo-geo";
import { TooManyPreviewsError, WriteDefinitivelyFailedError } from "../writes/service";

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

describe("errores de escrituras con confirmación", () => {
  it("el estado cambió entre preview y apply: dice que se volvió a previsualizar", () => {
    const { error, nivel } = mapUiError(new SnapshotChangedError());
    expect(error.code).toBe("cambio_estado_cambiado");
    expect(error.message).toMatch(/previsualizar/i);
    expect(nivel).toBe("warn");
  });

  it("la cuenta cambió entre preview y apply", () => {
    expect(mapUiError(new AccountChangedError()).error.code).toBe("cambio_cuenta_cambiada");
  });

  it("un cambio ya cerrado no invita a reintentar", () => {
    const { error } = mapUiError(new PendingActionNotFoundError());
    expect(error.code).toBe("cambio_cerrado");
    expect(error.message).not.toMatch(/inténtalo/i);
  });

  it("el límite de previews dice el tope", () => {
    const { error } = mapUiError(new TooManyPreviewsError(10));
    expect(error.code).toBe("cambio_limite");
    expect(error.message).toContain("10");
  });

  it("un rechazo definitivo de la plataforma lleva su código", () => {
    const { error } = mapUiError(new WriteDefinitivelyFailedError("gtm_permiso"));
    expect(error.code).toBe("cambio_rechazado");
    expect(error.message).toContain("gtm_permiso");
  });
});

describe("auditoría sin cuenta de datos SEO", () => {
  it("dice que hay que conectarla antes de pedirla, no «error interno»", () => {
    const { error } = mapUiError(new DataforseoAccountRequiredError());
    expect(error.code).toBe("datos_seo_sin_cuenta");
    expect(error.message).toContain("Datos SEO avanzados");
  });

  it("la cuenta solo está lista si está conectada, activa y sin error", () => {
    const base: DataforseoAccountState = { configurada: true, login: "a@b.es", enabled: true, status: "activa", accountId: "id", balanceUsd: 10, balanceCheckedAt: null };
    expect(cuentaDataforseoLista(base)).toBe(true);
    expect(cuentaDataforseoLista({ ...base, configurada: false })).toBe(false);
    expect(cuentaDataforseoLista({ ...base, enabled: false })).toBe(false);
    expect(cuentaDataforseoLista({ ...base, status: "error" })).toBe(false);
    expect(cuentaDataforseoLista({ ...base, status: "revocada" })).toBe(false);
  });

  it("pregunta de visibilidad en IA inválida (alta o edición): el mensaje va junto al campo de la pregunta", () => {
    const { error } = mapUiError(new GeoPreguntaInvalidaError("Escribe una pregunta."));
    expect(error.code).toBe("validacion");
    expect(error.fields?.question).toEqual(["Escribe una pregunta."]);
  });
});
