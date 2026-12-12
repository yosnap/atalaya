import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";
import type { CwvUrlsUi } from "@/server/ui/disponibilidad-functions";
import { CwvPaginas } from "./cwv-paginas";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: { children: React.ReactNode; to: string } & Record<string, unknown>) => <a href={to} {...props}>{children}</a>,
}));

async function aTexto(nodo: React.ReactElement): Promise<string> {
  const { prelude } = await prerender(<QueryClientProvider client={new QueryClient()}>{nodo}</QueryClientProvider>);
  return new Response(prelude).text();
}

const base: CwvUrlsUi = { web: { id: "w1", name: "Web", domain: "example.com" }, moduloActivo: true, puedeGestionar: true, claveGoogle: false, paginas: [], sugeridas: [], maximo: 25 };

describe("CwvPaginas", () => {
  it("con el módulo activo y sin clave dice que falta la clave", async () => {
    expect(await aTexto(<CwvPaginas siteId="w1" datos={base} />)).toContain("Falta la clave de Google");
  });
  it("con el módulo apagado no culpa a la clave", async () => {
    const html = await aTexto(<CwvPaginas siteId="w1" datos={{ ...base, moduloActivo: false }} />);
    expect(html).not.toContain("Falta la clave");
  });
});
