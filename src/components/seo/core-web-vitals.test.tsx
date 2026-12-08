import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";
import type { CwvSeoUi } from "@/server/ui/seo-functions";
import { CoreWebVitalsSeo } from "./core-web-vitals";

// El componente enlaza a Integraciones; simulamos Link para no montar el router en una prueba de texto.
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: { children: React.ReactNode; to: string } & Record<string, unknown>) => (
    <a href={to} {...props}>{children}</a>
  ),
}));

async function aTexto(nodo: React.ReactElement): Promise<string> {
  const { prelude } = await prerender(nodo);
  return new Response(prelude).text();
}

const vacia = (claveGoogle: boolean): CwvSeoUi => ({
  web: { id: "w1", name: "Web de prueba", domain: "example.com" },
  moduloActivo: true,
  puedeGestionar: true,
  frescura: null,
  campo: [],
  laboratorio: [],
  claveGoogle,
});

describe("CoreWebVitalsSeo", () => {
  it("sin clave de Google dice que falta y enlaza a Integraciones, sin culpar al tráfico", async () => {
    const html = await aTexto(<CoreWebVitalsSeo datos={vacia(false)} />);
    expect(html).toContain("Falta la clave de Google");
    expect(html).toContain("/integraciones/google");
    expect(html).not.toContain("poco tráfico");
  });

  it("con clave pero sin datos culpa al tráfico, no a la clave", async () => {
    const html = await aTexto(<CoreWebVitalsSeo datos={vacia(true)} />);
    expect(html).toContain("Sin datos de Core Web Vitals");
    expect(html).toContain("poco tráfico");
    expect(html).not.toContain("Falta la clave");
  });
});