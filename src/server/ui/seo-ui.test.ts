import { describe, expect, it } from "vitest";
import { busquedaPosicionesSchema, busquedaProblemasSchema, entradaAjustesAuditoria, entradaPalabras, entradaProblemasGrupo } from "../../shared/seo-ui";
import { SeoModuloApagadoError, SeoPermissionError, mapUiError } from "./ui-errors";

describe("errores de la interfaz de SEO", () => {
  it("un rol sin permiso recibe sin_permiso", () => {
    expect(mapUiError(new SeoPermissionError()).error.code).toBe("sin_permiso");
  });

  it("el módulo apagado se explica como validación", () => {
    const { error } = mapUiError(new SeoModuloApagadoError());
    expect(error.code).toBe("validacion");
    expect(error.message).toMatch(/SEO/);
  });
});

describe("estado de vista de SEO en la URL", () => {
  it("un filtro desconocido vuelve al valor por defecto sin error", () => {
    expect(busquedaProblemasSchema.parse({ estado: "inventado", gravedad: "alta" })).toEqual({ estado: undefined, gravedad: "alta" });
  });

  it("una palabra que no es un identificador se ignora", () => {
    expect(busquedaPosicionesSchema.parse({ palabra: "No Valido!" }).palabra).toBeUndefined();
  });
});

describe("entradas de las server functions de SEO", () => {
  const id = "0b1f2a3c-4d5e-4f60-8a7b-9c0d1e2f3a4b";

  it("rechaza un alta de palabras vacía con mensaje", () => {
    const r = entradaPalabras.safeParse({ siteId: id, texto: "" });
    expect(r.success).toBe(false);
  });

  it("rechaza ajustes de auditoría con páginas no enteras o modo desconocido", () => {
    expect(entradaAjustesAuditoria.safeParse({ siteId: id, auditMode: "mensual", auditMaxPages: 1.5, auditJavascript: false }).success).toBe(false);
    expect(entradaAjustesAuditoria.safeParse({ siteId: id, auditMode: "cada-hora", auditMaxPages: 10, auditJavascript: false }).success).toBe(false);
    expect(entradaAjustesAuditoria.safeParse({ siteId: id, auditMode: "demanda", auditMaxPages: 10, auditJavascript: true }).success).toBe(true);
  });

  it("los grupos de problemas exigen web y comprobación, y el estado va por defecto a abiertos", () => {
    expect(entradaProblemasGrupo.safeParse({ siteId: id }).success).toBe(false);
    expect(entradaProblemasGrupo.safeParse({ siteId: id, checkCode: "" }).success).toBe(false);
    const r = entradaProblemasGrupo.safeParse({ siteId: id, checkCode: "duplicate_title" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.estado).toBe("abierto");
  });
});
