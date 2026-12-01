import { describe, expect, it } from "vitest";
import { auditSnapshot, externalName, type GtmSnapshot } from "./audit-rules";
import { liveVersionSchema } from "./queries";
import enVivo from "./fixtures/en-vivo.json";
import conConsentimiento from "./fixtures/en-vivo-con-consentimiento.json";

const base = (live: unknown, extra: Partial<GtmSnapshot> = {}): GtmSnapshot => ({
  live: liveVersionSchema.parse(live), latestVersionId: "13", workspaces: [], ...extra,
});
const codigos = (s: GtmSnapshot) => auditSnapshot(s).map((f) => `${f.code}@${f.element}`);

describe("reglas de auditoría de GTM", () => {
  it("etiqueta sin activador: ignora las pausadas y las que se disparan por secuencia", () => {
    expect(codigos(base(enVivo)).filter((c) => c.startsWith("etiqueta_sin_activador"))).toEqual(["etiqueta_sin_activador@tag:2"]);
  });

  it("consentimiento ausente: sin activador de inicialización de consentimiento; presente, no avisa", () => {
    expect(codigos(base(enVivo))).toContain("consentimiento_ausente@contenedor");
    expect(codigos(base(conConsentimiento))).toEqual([]);
  });

  it("cambios sin publicar: un espacio con cambios da hallazgo y uno limpio no", () => {
    const s = base(conConsentimiento, { workspaces: [{ workspaceId: "1", name: "A", changes: 0 }, { workspaceId: "2", name: "B", changes: 3 }] });
    expect(codigos(s)).toEqual(["cambios_sin_publicar@workspace:2"]);
  });

  it("versión en vivo atrasada: solo a partir del umbral de versiones", () => {
    expect(codigos(base(conConsentimiento, { latestVersionId: "16" }))).toEqual([]);
    expect(codigos(base(conConsentimiento, { latestVersionId: "17" }))).toEqual(["version_en_vivo_atrasada@contenedor"]);
  });

  it("los ids son estables entre lecturas y el nombre externo se limpia", () => {
    expect(auditSnapshot(base(enVivo))).toEqual(auditSnapshot(base(enVivo)));
    expect(externalName("a\nb\u0000c")).toBe("a b c");
    expect(externalName("x".repeat(500))).toHaveLength(200);
    expect(externalName("  ")).toBeNull();
  });
});
