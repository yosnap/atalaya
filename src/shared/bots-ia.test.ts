import { describe, expect, it } from "vitest";
import { clasificarAgente, resumirTraficoBots } from "./bots-ia";

describe("bots de IA", () => {
  it("clasifica los agentes conocidos y descarta los que no son bots", () => {
    expect(clasificarAgente("Mozilla/5.0 (compatible; GPTBot/1.2)")?.clave).toBe("gptbot");
    expect(clasificarAgente("claudebot/1.0")?.clave).toBe("claudebot");
    expect(clasificarAgente("Mozilla/5.0 (compatible; Googlebot/2.1)")?.clave).toBe("googlebot");
    expect(clasificarAgente("AhrefsBot/7.0")?.clave).toBe("otros");
    expect(clasificarAgente("Mozilla/5.0 (Macintosh) Safari/605")).toBeUndefined();
  });

  it("separa rastreadores de IA y asistentes, y no cuenta fragmentos ambiguos como bot", () => {
    expect(clasificarAgente("ChatGPT-User/1.0")?.tipo).toBe("asistente-ia");
    expect(clasificarAgente("Mozilla/5.0 (compatible; GPTBot/1.2)")?.tipo).toBe("rastreador-ia");
    expect(clasificarAgente("Mozilla/5.0 (compatible; DuckAssistBot/1.2)")?.clave).toBe("asistentes-ia");
    expect(clasificarAgente("Mozilla/5.0 (compatible; Applebot-Extended/0.1)")?.clave).toBe("otros-ia");
    expect(clasificarAgente("Mozilla/5.0 (Linux) Chrome/120 Google-Extended")).toBeUndefined();
    expect(clasificarAgente("Mozilla/5.0 (iPhone) Crawlspace Robotics app")).toBeUndefined();
  });

  const f = (metric: string, dimensionValue: string, date: string, value: number) => ({ metric, dimensionKey: metric === "peticiones_bot" ? "bot" : "", dimensionValue, date, value });

  it("resume totales por tipo y distingue días sin dato de ceros reales", () => {
    const r = resumirTraficoBots(
      [
        f("peticiones", "", "2026-11-01", 100), f("bots_leidos", "", "2026-11-01", 1), f("peticiones_bot", "gptbot", "2026-11-01", 10), f("peticiones_bot", "asistentes-ia", "2026-11-01", 5),
        f("peticiones_bot", "googlebot", "2026-11-01", 30),
        f("peticiones", "", "2026-11-02", 100), f("bots_leidos", "", "2026-11-02", 1),
        f("peticiones", "", "2026-11-03", 100),
      ],
      ["2026-11-01", "2026-11-02", "2026-11-03"],
    );
    expect(r.totalPeticiones).toBe(200);
    expect(r.totalBots).toBe(45);
    expect(r.totalRastreadoresIa).toBe(10);
    expect(r.totalAsistentesIa).toBe(5);
    expect(r.diasSinDato).toBe(1);
    expect(r.ultimaLectura).toBe("2026-11-02");
    expect(r.familias[0]!.clave).toBe("googlebot");
    expect(r.familias[0]!.serie).toEqual([{ dia: "2026-11-01", valor: 30 }, { dia: "2026-11-02", valor: 0 }, { dia: "2026-11-03", valor: null }]);
  });

  it("sin ninguna marca de lectura todo es sin dato, no cero", () => {
    const r = resumirTraficoBots([f("peticiones", "", "2026-11-01", 100)], ["2026-11-01"]);
    expect(r.diasSinDato).toBe(1);
    expect(r.ultimaLectura).toBeNull();
    expect(r.familias).toEqual([]);
    expect(r.totalPeticiones).toBe(0);
  });

  it("cuenta los días truncados y agrupa las claves desconocidas en otros", () => {
    const r = resumirTraficoBots([f("bots_leidos", "", "2026-11-01", 1), f("bots_truncado", "", "2026-11-01", 1), f("peticiones_bot", "clave-vieja", "2026-11-01", 7)], ["2026-11-01"]);
    expect(r.diasTruncados).toBe(1);
    expect(r.familias.map((x) => [x.clave, x.total])).toEqual([["otros", 7]]);
  });
});
