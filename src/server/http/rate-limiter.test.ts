import { describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, webDb } from "../db/test/helpers";
import { createRateLimiter } from "./rate-limiter";

closeDatabasesAfterAll();

describe("purga del limitador", () => {
  it("el límite diario sigue vigente tras una purga a las 3 h UTC", async () => {
    const bucket = `prueba-diario-${crypto.randomUUID()}`;
    const diaria = [{ seconds: 86_400, max: 3 }];
    let ahora = new Date("2090-03-10T01:00:00Z");
    const limiter = createRateLimiter({ db: webDb(), now: () => ahora });
    for (let i = 0; i < 3; i++) expect((await limiter.consume(bucket, diaria)).ok).toBe(true);
    expect((await limiter.consume(bucket, diaria)).ok).toBe(false);
    // Tres horas después de medianoche: la ventana sigue viva y la purga no debe llevarse su contador.
    ahora = new Date("2090-03-10T03:00:00Z");
    await limiter.consume(bucket, diaria);
    ahora = new Date("2090-03-10T03:10:00Z");
    const decision = await limiter.consume(bucket, diaria);
    expect(decision.ok).toBe(false);
    // Al día siguiente la ventana es otra y vuelve a haber hueco.
    ahora = new Date("2090-03-11T00:00:05Z");
    expect((await limiter.consume(bucket, diaria)).ok).toBe(true);
  });
});
