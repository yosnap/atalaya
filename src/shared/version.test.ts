import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { VERSION } from "./version";

describe("versión que se enseña junto al logo", () => {
  it("coincide con la del package.json", () => {
    const paquete = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as { version: string };
    expect(VERSION).toBe(paquete.version);
  });

  it("es una versión semántica", () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
