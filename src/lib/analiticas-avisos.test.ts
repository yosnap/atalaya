import { describe, expect, it } from "vitest";
import type { AnaliticasUi, FuenteFichaUi } from "@/shared/ui-contract";
import { avisosDeAnaliticas } from "./analiticas-avisos";

const ficha = (source: string, estado: FuenteFichaUi["estado"], ultimoDia: string | null = "2026-11-28"): FuenteFichaUi => ({
  connectionId: source, source, label: null, estado, ultimoDia, ultimaLecturaOk: null,
});

function base(sobre: Partial<AnaliticasUi> = {}): AnaliticasUi {
  const ga4 = ficha("ga4", "al_dia");
  return {
    web: { id: "w", name: "Web", domain: "x.example.com" },
    periodo: "30d", fuente: "ga4", desde: "2026-11-01", hasta: "2026-11-30", comparando: false,
    fuentes: [ga4], conexion: { ...ga4, baseDia: "Europe/Madrid", conectada: true },
    moduloActivo: true, series: [], desgloses: [], anotaciones: [],
    ...sobre,
  };
}

describe("avisosDeAnaliticas", () => {
  it("al día y sin otras fuentes caídas no avisa", () => {
    expect(avisosDeAnaliticas(base())).toEqual([]);
  });

  it("una fuente sin conectar avisa y remite a Conexiones", () => {
    const [a] = avisosDeAnaliticas(base({ fuente: "clarity", conexion: null, fuentes: [] }));
    expect(a?.titulo).toContain("no está conectada");
    expect(a?.conEnlace).toBe(true);
  });

  it("una lectura fallida dice hasta qué día llegan las cifras", () => {
    const f = ficha("ga4", "error");
    const [a] = avisosDeAnaliticas(base({ conexion: { ...f, baseDia: "UTC", conectada: true }, fuentes: [f] }));
    expect(a?.nivel).toBe("error");
    expect(a?.texto).toContain("28/11/2026");
  });

  it("una conexión revocada no muestra cifras y lo dice", () => {
    const f = ficha("ga4", "desconectada");
    const [a] = avisosDeAnaliticas(base({ conexion: { ...f, baseDia: "UTC", conectada: false }, fuentes: [f] }));
    expect(a?.id).toBe("desconectada");
  });

  it("avisa de otras fuentes que fallan aunque la elegida esté al día", () => {
    const avisos = avisosDeAnaliticas(base({ fuentes: [ficha("ga4", "al_dia"), ficha("cloudflare", "error")] }));
    expect(avisos.map((a) => a.id)).toEqual(["otras"]);
    expect(avisos[0]?.texto).toContain("Cloudflare");
  });

  it("con el módulo apagado solo avisa de eso", () => {
    expect(avisosDeAnaliticas(base({ moduloActivo: false })).map((a) => a.id)).toEqual(["modulo"]);
  });
});
