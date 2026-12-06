import { describe, expect, it } from "vitest";
import { CONNECTION_SOURCES } from "./connection-sources";
import { MODULE_SOURCES, MODULES, moduleOfSource } from "./modules";

describe("MODULE_SOURCES", () => {
  it("clasifica todas las fuentes menos GTM, que no escribe métricas de ningún módulo", () => {
    expect(moduleOfSource("gtm")).toBeNull();
    for (const source of CONNECTION_SOURCES) {
      if (source === "gtm") continue;
      expect(MODULE_SOURCES[source]).toBeDefined();
      expect(MODULES).toContain(MODULE_SOURCES[source]);
    }
  });

  it("deja cada fuente en su módulo", () => {
    expect(moduleOfSource("ga4")).toBe("analiticas");
    expect(moduleOfSource("clarity")).toBe("analiticas");
    expect(moduleOfSource("cloudflare")).toBe("analiticas");
    expect(moduleOfSource("search_console")).toBe("seo");
    expect(moduleOfSource("google_ads")).toBe("campanas");
    expect(moduleOfSource("meta_ads")).toBe("campanas");
    expect(moduleOfSource("tiktok_ads")).toBe("campanas");
  });
});
