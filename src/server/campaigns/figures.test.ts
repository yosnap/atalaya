import { describe, expect, it } from "vitest";
import { MAX_RATE_AGE_DAYS, loadRateLookup } from "./figures";

const fx = {
  ratesBetween: async () => [
    { rateDate: "2026-11-27", currencyCode: "USD", eurRate: "1.10" },
    { rateDate: "2026-11-20", currencyCode: "USD", eurRate: "1.05" },
  ],
};

describe("tipos del BCE para fines de semana y festivos", () => {
  it("usa el último tipo publicado con su fecha y respeta el máximo de días", async () => {
    const tipo = await loadRateLookup(fx, [{ date: "2026-11-29", currency: "USD" }]);
    expect(tipo("2026-11-27", "USD")).toEqual({ rate: "1.10", rateDate: "2026-11-27" });
    expect(tipo("2026-11-29", "USD")).toEqual({ rate: "1.10", rateDate: "2026-11-27" });
    expect(tipo("2026-11-27", "GBP")).toBeUndefined();
    expect(tipo("2026-12-05", "USD")).toBeUndefined();
    expect(MAX_RATE_AGE_DAYS).toBe(7);
  });
});
