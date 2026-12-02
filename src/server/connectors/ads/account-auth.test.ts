import { describe, expect, it } from "vitest";
import { forWorkspace } from "../../db";
import { closeDatabasesAfterAll, workerDb } from "../../db/test/helpers";
import type { GoogleOAuthConfig } from "../../oauth/google-config";
import { seedAdsSite } from "../../sources/ads/test-helpers";
import { createRecordingTransport } from "../recording-transport";
import { AuthExpiredError } from "../source-reader";
import { createAdsAuth } from "./account-auth";

closeDatabasesAfterAll();

describe("acceso a cuentas de anuncios", () => {
  it("una cuenta de Google sin el permiso adwords da un error claro antes de pedir nada", async () => {
    const s = await seedAdsSite("google_ads", { externalId: "1234567890" });
    const rec = createRecordingTransport({});
    const auth = createAdsAuth({
      db: workerDb(),
      getData: (w) => forWorkspace(workerDb(), w),
      transport: rec.transport,
      settings: { developerToken: "dev", googleConfig: {} as GoogleOAuthConfig },
    });
    const error = await auth.resolve(s.workspaceId, "google_ads", s.cuenta.providerAccountId).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AuthExpiredError);
    expect((error as Error).message).toContain("adwords");
    expect(rec.count()).toBe(0);
  });
});
