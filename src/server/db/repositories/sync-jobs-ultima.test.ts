import { describe, expect, it } from "vitest";
import { seedAdsSite } from "../../sources/ads/test-helpers";
import { closeDatabasesAfterAll, workerDb } from "../test/helpers";
import { createSyncJobsRepository } from "./sync-jobs";

closeDatabasesAfterAll();

describe("última ejecución del espacio", () => {
  it("ignora trabajos solo encolados y no cruza espacios", async () => {
    const a = await seedAdsSite("meta_ads", { externalId: "act_1111111111", currency: "EUR" });
    const b = await seedAdsSite("meta_ads", { externalId: "act_2222222222", currency: "EUR" });
    const repoA = createSyncJobsRepository(workerDb(), a.workspaceId);
    const repoB = createSyncJobsRepository(workerDb(), b.workspaceId);
    const nuevo = { siteId: a.site.id, source: "tipos_cambio" as const, kind: "diaria" as const, rangeFrom: "2026-12-02", rangeTo: "2026-12-02" };

    expect(await repoA.ultimaEjecucion()).toBeNull();
    const encolado = await repoA.create(nuevo);
    expect(await repoA.ultimaEjecucion()).toBeNull();

    await repoA.markStarted(encolado.id);
    const ultima = await repoA.ultimaEjecucion();
    expect(ultima).toBeInstanceOf(Date);
    expect(Date.now() - (ultima as Date).getTime()).toBeLessThan(60_000);
    expect(await repoB.ultimaEjecucion()).toBeNull();
  });
});
