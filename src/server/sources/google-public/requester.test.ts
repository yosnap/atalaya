import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { ConnectorInactiveError } from "../../connectors/connector";
import { createRecordingTransport } from "../../connectors/recording-transport";
import { crearLogger } from "../../logger";
import { createGooglePublicRequester, GOOGLE_PUBLIC_KEY_MISSING_NOTICE } from "./requester";

const CLAVE = `AIza${"Zq8".repeat(11)}`;
const CRUX = "https://chromeuxreport.googleapis.com/v1/records:queryRecord";
const PSI = "https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed?url=https%3A%2F%2Fejemplo.com";
const scope = { workspaceId: "e1" };

describe("datos públicos de Google", () => {
  it("sin clave no sale ninguna petición", async () => {
    const rec = createRecordingTransport();
    const pedir = createGooglePublicRequester({ transport: rec.transport, apiKey: undefined });
    await expect(pedir(scope, { url: CRUX, method: "POST", body: "{}" })).rejects.toBeInstanceOf(ConnectorInactiveError);
    await expect(pedir(scope, { url: PSI })).rejects.toBeInstanceOf(ConnectorInactiveError);
    expect(rec.count()).toBe(0);
    expect(GOOGLE_PUBLIC_KEY_MISSING_NOTICE).toBe("Falta la clave de Google para Core Web Vitals");
  });

  it("con clave la añade a la consulta y respeta los parámetros del llamador", async () => {
    const rec = createRecordingTransport({ "GET pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed": { body: "{}" } });
    await createGooglePublicRequester({ transport: rec.transport, apiKey: CLAVE })(scope, { url: PSI });
    const url = new URL(rec.calls[0]!.url);
    expect(url.searchParams.get("key")).toBe(CLAVE);
    expect(url.searchParams.get("url")).toBe("https://ejemplo.com");
  });

  it("la clave no aparece en el error ni en el log", async () => {
    const lineas: string[] = [];
    const logger = crearLogger({ level: "debug", secretos: [CLAVE], destino: new Writable({ write(c, _e, cb) { lineas.push(String(c)); cb(); } }) });
    const transport = async (p: { url: string }) => {
      throw new Error(`fallo en ${p.url}`);
    };
    const error = (await createGooglePublicRequester({ transport, apiKey: CLAVE })(scope, { url: PSI }).catch((e: Error) => e)) as Error;
    expect(error.message).not.toContain(CLAVE);
    logger.error({ url: `${PSI}&key=${CLAVE}`, mensaje: `fallo ${CLAVE}` }, "fallo");
    expect(lineas.join("")).not.toContain(CLAVE);
  });
});
