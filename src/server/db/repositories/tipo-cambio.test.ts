import { describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, createWorkspace } from "../test/helpers";

closeDatabasesAfterAll();

describe("tipo de cambio del espacio", () => {
  it("sin fila devuelve 0,92 y guardar crea la fila (upsert)", async () => {
    const espacio = await createWorkspace();
    expect((await espacio.settings.get()).usdEurRate).toBe(0.92);
    expect((await espacio.settings.setUsdEurRate("0,9")).usdEurRate).toBe(0.9);
    expect((await espacio.settings.get()).usdEurRate).toBe(0.9);
    expect((await espacio.settings.setUsdEurRate(0.9234)).usdEurRate).toBe(0.9234);
  });

  it("rechaza valores inválidos sin tocar lo guardado", async () => {
    const espacio = await createWorkspace();
    await espacio.settings.setUsdEurRate(1.1);
    for (const malo of ["", "abc", 0, -2, 11, "0,92345"]) await expect(espacio.settings.setUsdEurRate(malo)).rejects.toThrow();
    expect((await espacio.settings.get()).usdEurRate).toBe(1.1);
  });

  it("no cruza espacios", async () => {
    const a = await createWorkspace();
    const b = await createWorkspace();
    await a.settings.setUsdEurRate(1.2);
    expect((await b.settings.get()).usdEurRate).toBe(0.92);
  });
});
