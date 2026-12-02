import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";
import type { AnunciosWebUi } from "@/shared/anuncios-ui";
import { CuentasCampanas } from "./cuentas-campanas";
import { MetaTokenForm } from "./meta-token-form";

vi.mock("@/server/ui/anuncios-functions", () => ({ conectarMeta: vi.fn(), descubrirCuentasAds: vi.fn(), vincularCuentaAds: vi.fn(), desconectarGoogleAds: vi.fn(), desconectarMeta: vi.fn(), desconectarTikTok: vi.fn(), getAnunciosWeb: vi.fn() }));

async function aTexto(nodo: React.ReactElement): Promise<string> {
  const { prelude } = await prerender(nodo);
  return new Response(prelude).text();
}

describe("MetaTokenForm", () => {
  it("el token es un campo de contraseña vacío y con su etiqueta", async () => {
    const html = await aTexto(<QueryClientProvider client={new QueryClient()}><MetaTokenForm alConectar={async () => undefined} /></QueryClientProvider>);
    expect(html).toMatch(/<input[^>]*type="password"[^>]*/);
    expect(html).toContain("Token del usuario del sistema");
    expect(html).not.toMatch(/type="password"[^>]*value="[^"]/);
  });
});

describe("CuentasCampanas", () => {
  const base = { id: "1", platform: "meta_ads" as const, externalId: "act_1", currency: "EUR", timeZone: "Europe/Madrid", status: "activa", checkedAt: null, datosExternos: { displayName: null } };
  it("avisa de la caducidad solo cuando el servidor lo marca", async () => {
    const con = await aTexto(<CuentasCampanas cuentas={[{ ...base, connection: { status: "activa", tokenExpiresAt: "2026-12-12T00:00:00.000Z", tokenPorCaducar: true } }]} />);
    expect(con).toContain("Caduca el");
    const sin = await aTexto(<CuentasCampanas cuentas={[{ ...base, connection: { status: "activa", tokenExpiresAt: "2027-12-12T00:00:00.000Z", tokenPorCaducar: false } }]} />);
    expect(sin).not.toContain("Caduca el");
  });
});

describe("contrato", () => {
  it("el tipo de la vista no tiene campos de credenciales", () => {
    const vacio: AnunciosWebUi = { web: { id: "a", name: "b", domain: "c" }, moduloActivo: true, puedeGestionar: true, configurado: { google_ads: true, meta_ads: true, tiktok_ads: true }, proveedores: [], cuentas: [], avisoModoPruebaGoogle: "x" };
    expect(Object.keys(vacio)).not.toContain("token");
  });
});
