import { describe, expect, it } from "vitest";
import { busquedaConsultasSeoSchema, busquedaInvestigacionSchema, busquedaPosicionesSchema, busquedaProblemasSchema, entradaAccionGrupo, entradaAccionProblema, entradaAjustesAuditoria, entradaConsultasSeo, entradaInvestigar, entradaInvestigacion, entradaPalabras, entradaProblemasGrupo, entradaPromoverInvestigada, entradaSeguirConsulta } from "../../shared/seo-ui";
import { DuplicateReservationError } from "../seo/budget";
import { InvestigacionFilaNoEncontradaError, SeoModuloApagadoError, SeoPermissionError, mapUiError } from "./ui-errors";

describe("errores de la interfaz de SEO", () => {
  it("un rol sin permiso recibe sin_permiso", () => {
    expect(mapUiError(new SeoPermissionError()).error.code).toBe("sin_permiso");
  });

  it("el módulo apagado se explica como validación", () => {
    const { error } = mapUiError(new SeoModuloApagadoError());
    expect(error.code).toBe("validacion");
    expect(error.message).toMatch(/SEO/);
  });

  it("una investigación repetida el mismo día se explica sin tecnicismos", () => {
    const { error } = mapUiError(new DuplicateReservationError("inv:x"));
    expect(error.code).toBe("validacion");
    expect(error.message).toMatch(/hoy|curso/i);
  });

  it("una palabra investigada que ya no está se explica como no encontrada", () => {
    const { error } = mapUiError(new InvestigacionFilaNoEncontradaError());
    expect(error.code).toBe("no_encontrada");
  });
});

describe("estado de vista de SEO en la URL", () => {
  it("un filtro desconocido vuelve al valor por defecto sin error", () => {
    expect(busquedaProblemasSchema.parse({ estado: "inventado", gravedad: "alta" })).toEqual({ estado: undefined, gravedad: "alta" });
  });

  it("una palabra que no es un identificador se ignora", () => {
    expect(busquedaPosicionesSchema.parse({ palabra: "No Valido!" }).palabra).toBeUndefined();
  });

  it("la búsqueda de consultas acepta valores raros y vuelve a los defectos sin error", () => {
    expect(busquedaConsultasSeoSchema.parse({ orden: "inventado", pagina: "abc", filtro: "x".repeat(101) })).toEqual({ filtro: undefined, orden: undefined, pagina: undefined });
    expect(busquedaConsultasSeoSchema.parse({ orden: "posicion", pagina: "3", filtro: "zapatos" })).toEqual({ filtro: "zapatos", orden: "posicion", pagina: 3 });
    expect(entradaConsultasSeo.parse({ siteId: "0b1f2a3c-4d5e-4f60-8a7b-9c0d1e2f3a4b" })).toEqual({
      siteId: "0b1f2a3c-4d5e-4f60-8a7b-9c0d1e2f3a4b",
      filtro: "",
      orden: "clics",
      pagina: 1,
    });
  });

  it("la búsqueda de investigaciones ignora runs inventados y páginas raras", () => {
    expect(busquedaInvestigacionSchema.parse({ run: "no-es-uuid", pagina: "abc" })).toEqual({ run: undefined, pagina: undefined });
    expect(entradaInvestigacion.parse({ siteId: "0b1f2a3c-4d5e-4f60-8a7b-9c0d1e2f3a4b" })).toEqual({
      siteId: "0b1f2a3c-4d5e-4f60-8a7b-9c0d1e2f3a4b",
      run: undefined,
      pagina: 1,
    });
    expect(entradaInvestigacion.parse({ siteId: "0b1f2a3c-4d5e-4f60-8a7b-9c0d1e2f3a4b", run: "0b1f2a3c-4d5e-4f60-8a7b-9c0d1e2f3a4c", pagina: "2" })).toEqual({
      siteId: "0b1f2a3c-4d5e-4f60-8a7b-9c0d1e2f3a4b",
      run: "0b1f2a3c-4d5e-4f60-8a7b-9c0d1e2f3a4c",
      pagina: 2,
    });
  });
});

describe("entradas de las server functions de SEO", () => {
  const id = "0b1f2a3c-4d5e-4f60-8a7b-9c0d1e2f3a4b";

  it("rechaza un alta de palabras vacía con mensaje", () => {
    const r = entradaPalabras.safeParse({ siteId: id, texto: "" });
    expect(r.success).toBe(false);
  });

  it("seguir una consulta exige texto y no pasa de 200 caracteres", () => {
    expect(entradaSeguirConsulta.safeParse({ siteId: id, consulta: "  " }).success).toBe(false);
    expect(entradaSeguirConsulta.safeParse({ siteId: id, consulta: "x".repeat(201) }).success).toBe(false);
    expect(entradaSeguirConsulta.parse({ siteId: id, consulta: "  zapatos de piel  " }).consulta).toBe("zapatos de piel");
  });

  it("investigar exige una semilla y recorta los espacios", () => {
    expect(entradaInvestigar.safeParse({ siteId: id, semilla: "" }).success).toBe(false);
    expect(entradaInvestigar.safeParse({ siteId: id, semilla: "x".repeat(201) }).success).toBe(false);
    expect(entradaInvestigar.parse({ siteId: id, semilla: "  fontanero zaragoza  " }).semilla).toBe("fontanero zaragoza");
  });

  it("promover una palabra investigada exige web y fila", () => {
    expect(entradaPromoverInvestigada.safeParse({ siteId: id }).success).toBe(false);
    expect(entradaPromoverInvestigada.safeParse({ siteId: id, filaId: "no-es-uuid" }).success).toBe(false);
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

  it("la acción sobre un problema exige un identificador válido y una acción conocida", () => {
    expect(entradaAccionProblema.safeParse({ siteId: id, accion: "resolver", publicId: "no-es-un-id" }).success).toBe(false);
    expect(entradaAccionProblema.safeParse({ siteId: id, accion: "borrar", publicId: "iss_234567abcdefghij2345" }).success).toBe(false);
    expect(entradaAccionProblema.safeParse({ siteId: id, accion: "ignorar", publicId: "iss_234567abcdefghij2345" }).success).toBe(true);
  });

  it("la acción por lote exige web, comprobación y una acción de lote", () => {
    expect(entradaAccionGrupo.safeParse({ siteId: id, accion: "deshacer", checkCode: "no_title" }).success).toBe(false);
    expect(entradaAccionGrupo.safeParse({ siteId: id, accion: "resolver" }).success).toBe(false);
    expect(entradaAccionGrupo.safeParse({ siteId: id, accion: "resolver", checkCode: "no_title" }).success).toBe(true);
  });
});
