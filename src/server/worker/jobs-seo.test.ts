import { describe, expect, it } from "vitest";
import { JOBS } from "./jobs";
import { ALL_QUEUES, QUEUE_NAMES } from "./queues";

describe("trabajos del módulo SEO", () => {
  it("cada cola de SEO está creada y tiene su trabajo, y todos dependen del módulo seo", () => {
    const colas = [QUEUE_NAMES.seoPosiciones, QUEUE_NAMES.crux, QUEUE_NAMES.seoSearchConsole, QUEUE_NAMES.seoAuditoriaLanzar, QUEUE_NAMES.seoAuditoriaSondear];
    for (const cola of colas) {
      expect(ALL_QUEUES).toContain(cola);
      const trabajo = JOBS.find((j) => j.queue === cola);
      expect(trabajo?.module).toBe("seo");
    }
  });

  it("la clave de deduplicación de la auditoría es única por auditoría", () => {
    const sondeo = JOBS.find((j) => j.queue === QUEUE_NAMES.seoAuditoriaSondear);
    const a = { workspaceId: "w", siteId: "s", auditId: "a1" };
    expect(sondeo?.dedupeKey(a as never)).not.toBe(sondeo?.dedupeKey({ ...a, auditId: "a2" } as never));
  });
});
