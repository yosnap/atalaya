import { describe, expect, it } from "vitest";
import { ERRORES_AUDITORIA, descripcionErrorAuditoria } from "./seo";

describe("descripcionErrorAuditoria", () => {
  it("cada código conocido lleva etiqueta y explicación en claro", () => {
    for (const codigo of Object.keys(ERRORES_AUDITORIA)) {
      const descripcion = descripcionErrorAuditoria(codigo);
      expect(descripcion.etiqueta.length).toBeGreaterThan(0);
      expect(descripcion.explicacion).not.toBeNull();
      expect(descripcion.explicacion!.length).toBeGreaterThan(0);
    }
  });

  it("un código desconocido se muestra tal cual y sin explicación", () => {
    expect(descripcionErrorAuditoria("codigo_raro")).toEqual({ etiqueta: "codigo_raro", explicacion: null });
  });
});