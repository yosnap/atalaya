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

  it("resume totales, IA y días sin dato", () => {
    const f = (metric: string, dimensionValue: string, date: string, value: number) => ({ metric, dimensionKey: metric === "peticiones_bot" ? "bot" : "", dimensionValue, date, value });
    const r = resumirTraficoBots(
      [f("peticiones", "", "2026-11-01", 100), f("peticiones_bot", "gptbot", "2026-11-01", 10), f("peticiones_bot", "googlebot", "2026-11-01", 30)],
      ["2026-11-01", "2026-11-02"],
    );
    expect(r.totalPeticiones).toBe(100);
    expect(r.totalBots).toBe(40);
    expect(r.totalIa).toBe(10);
    expect(r.familias[0]!.clave).toBe("googlebot");
    expect(r.familias[0]!.serie).toEqual([{ dia: "2026-11-01", valor: 30 }, { dia: "2026-11-02", valor: null }]);
  });
});
