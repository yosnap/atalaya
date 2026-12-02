import { describe, expect, it } from "vitest";
import { adsFixture } from "../../connectors/ads/test-fixtures";
import { createRecordingTransport } from "../../connectors/recording-transport";
import { ModuleDisabledError } from "../../connectors/connector";
import { DayBasisChangedError, PermissionDeniedError, TransientError } from "../../connectors/source-reader";
import { forWorkspace } from "../../db";
import { closeDatabasesAfterAll, workerDb } from "../../db/test/helpers";
import { seedAdsSite } from "../ads/test-helpers";
import { createGoogleAdsReader } from "./reader";

closeDatabasesAfterAll();

const RUTA = "POST googleads.googleapis.com/v26/customers/1234567890/googleAds:searchStream";
const AHORA = new Date("2026-12-02T10:00:00Z");
const auth = { resolve: async () => ({ platform: "google_ads" as const, accessToken: "token-acceso-prueba", developerToken: "token-desarrollador-prueba" }), handleFailure: async () => undefined };

async function montar(informe: string, opciones: { modulo?: boolean; cuenta?: string } = {}) {
  const s = await seedAdsSite("google_ads", { externalId: "1234567890", ...(opciones.modulo === undefined ? {} : { modulo: opciones.modulo }) });
  const rec = createRecordingTransport({
    [RUTA]: (p) => ({ body: String(p.body).includes("FROM customer") ? adsFixture(opciones.cuenta ?? "google-ads/cuenta.json") : adsFixture(informe) }),
  });
  const lector = createGoogleAdsReader({ db: workerDb(), getData: (w) => forWorkspace(workerDb(), w), transport: rec.transport, auth, now: () => AHORA });
  return { ...s, rec, lector };
}

describe("lector de Google Ads", () => {
  it("convierte micros a decimal exacto, guarda las campañas nuevas y es idempotente", async () => {
    const s = await montar("google-ads/informe-campanas.json");
    const filas = await s.lector.readDay(s.alcance, "2026-11-29");
    const de = (id: string, metric: string) => filas.find((f) => f.dimensionValue === id && f.metric === metric)?.value;
    expect(de("111", "gasto")).toBe(12.345678);
    expect(de("222", "gasto")).toBe(0.000001);
    expect(de("111", "conversiones")).toBe(3.5);
    expect(de("111", "valor_conversiones")).toBe(120.25);
    expect(de("111", "clics")).toBe(50);
    expect(filas.every((f) => f.module === "campanas" && f.source === "google_ads" && f.dimensionKey === "campaign" && f.date === "2026-11-29")).toBe(true);
    const campanas = await s.data.adCampaigns.listForAccount(s.cuenta.id);
    expect(campanas.map((c) => [c.externalId, c.name, c.status])).toEqual([["111", "Marca - búsqueda", "activa"], ["222", "Campaña nueva", "pausada"]]);
    expect(await s.lector.readDay(s.alcance, "2026-11-29")).toEqual(filas);
    expect((await s.data.adCampaigns.listForAccount(s.cuenta.id)).length).toBe(2);
  });

  it("un día sin datos no devuelve filas", async () => {
    const s = await montar("google-ads/informe-pagina-vacia-dia-sin-datos.json");
    expect(await s.lector.readDay(s.alcance, "2026-11-29")).toEqual([]);
  });

  it("aplaza el día en curso de la cuenta y corta si la zona o la moneda cambian", async () => {
    const s = await montar("google-ads/informe-campanas.json");
    await expect(s.lector.readDay(s.alcance, "2026-12-02")).rejects.toBeInstanceOf(TransientError);
    const otra = await montar("google-ads/informe-campanas.json");
    const rec = createRecordingTransport({ [RUTA]: () => ({ body: JSON.stringify([{ results: [{ customer: { currencyCode: "USD", timeZone: "America/New_York" } }] }]) }) });
    const lector = createGoogleAdsReader({ db: workerDb(), getData: (w) => forWorkspace(workerDb(), w), transport: rec.transport, auth, now: () => AHORA });
    await expect(lector.readDay(otra.alcance, "2026-11-29")).rejects.toBeInstanceOf(DayBasisChangedError);
  });

  it("el token de desarrollador sin aprobar da un aviso concreto sin reintento", async () => {
    const s = await montar("google-ads/informe-campanas.json");
    const rec = createRecordingTransport({ [RUTA]: () => ({ status: 403, body: adsFixture("google-ads/error-token-desarrollador-no-aprobado.json") }) });
    const lector = createGoogleAdsReader({ db: workerDb(), getData: (w) => forWorkspace(workerDb(), w), transport: rec.transport, auth, now: () => AHORA });
    const error = await lector.readDay(s.alcance, "2026-11-29").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PermissionDeniedError);
    expect((error as Error).message).toContain("token de desarrollador");
    expect(rec.count()).toBe(1);
  });

  it("con el módulo apagado no sale ninguna petición", async () => {
    const s = await montar("google-ads/informe-campanas.json", { modulo: false });
    await expect(s.lector.readDay(s.alcance, "2026-11-29")).rejects.toBeInstanceOf(ModuleDisabledError);
    expect(s.rec.count()).toBe(0);
  });
});
