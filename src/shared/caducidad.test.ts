import { describe, expect, it } from "vitest";
import { finDeDia } from "./caducidad";

describe("finDeDia (Europe/Madrid)", () => {
  it("un día de invierno vence a las 22:59:59.999 UTC", () => {
    expect(finDeDia("2026-12-15").toISOString()).toBe("2026-12-15T22:59:59.999Z");
  });

  it("un día de verano vence a las 21:59:59.999 UTC", () => {
    expect(finDeDia("2026-07-15").toISOString()).toBe("2026-07-15T21:59:59.999Z");
  });

  it("el día en que se adelanta la hora (29/03/2026) dura 23 horas y vence a las 21:59:59.999 UTC", () => {
    expect(finDeDia("2026-03-29").toISOString()).toBe("2026-03-29T21:59:59.999Z");
  });

  it("el día antes del cambio de marzo aún vence en hora de invierno", () => {
    expect(finDeDia("2026-03-28").toISOString()).toBe("2026-03-28T22:59:59.999Z");
  });

  it("el día en que se atrasa la hora (25/10/2026) dura 25 horas y vence a las 22:59:59.999 UTC", () => {
    expect(finDeDia("2026-10-25").toISOString()).toBe("2026-10-25T22:59:59.999Z");
  });

  it("el día antes del cambio de octubre aún vence en hora de verano", () => {
    expect(finDeDia("2026-10-24").toISOString()).toBe("2026-10-24T21:59:59.999Z");
  });

  it("cruza fin de mes y de año", () => {
    expect(finDeDia("2026-12-31").toISOString()).toBe("2026-12-31T22:59:59.999Z");
    expect(finDeDia("2026-02-28").toISOString()).toBe("2026-02-28T22:59:59.999Z");
  });
});
