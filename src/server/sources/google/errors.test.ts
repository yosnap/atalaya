import { describe, expect, it } from "vitest";
import { ApiDisabledError, AuthExpiredError, QuotaExceededError } from "../../connectors/source-reader";
import { errorFromGoogleResponse } from "./errors";

const cuerpo = (reason: string) => JSON.stringify({ error: { errors: [{ reason }] } });

describe("errorFromGoogleResponse", () => {
  it.each(["rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded", "dailyLimitExceeded"])(
    "un 403 por %s es un límite reintentable y no una credencial caducada",
    (motivo) => {
      const error = errorFromGoogleResponse(403, cuerpo(motivo));
      expect(error).toBeInstanceOf(QuotaExceededError);
      expect(error).not.toBeInstanceOf(AuthExpiredError);
    },
  );

  it("un 403 por API desactivada sigue siendo ApiDisabledError", () => {
    expect(errorFromGoogleResponse(403, cuerpo("accessNotConfigured"))).toBeInstanceOf(ApiDisabledError);
  });

  it("un 403 sin motivo conocido sigue siendo credencial sin permiso", () => {
    expect(errorFromGoogleResponse(403, cuerpo("forbidden"))).toBeInstanceOf(AuthExpiredError);
    expect(errorFromGoogleResponse(403, "no es json")).toBeInstanceOf(AuthExpiredError);
  });
});
