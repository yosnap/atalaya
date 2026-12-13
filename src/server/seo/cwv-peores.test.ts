import { describe, expect, it } from "vitest";
import { peoresCwv } from "./cwv-peores";

const l = (url: string, score: number | null, lcpMs: number | null) => ({ url, score, lcpMs, cls: null });

describe("peoresCwv", () => {
  it("ordena por puntuación más baja, luego LCP más alto, y deja las sin puntuación al final", () => {
    const r = peoresCwv([l("/sin", null, 9000), l("/b", 80, 2000), l("/a", 40, 1000), l("/c", 40, 3000)], 3);
    expect(r.map((x) => x.url)).toEqual(["/c", "/a", "/b"]);
  });
  it("respeta el tope", () => {
    expect(peoresCwv([l("/a", 1, 1), l("/b", 2, 1)], 1)).toHaveLength(1);
  });
});
