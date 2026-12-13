import { prerender } from "react-dom/static";
import { describe, expect, it } from "vitest";
import { Interruptor } from "./interruptor";

async function aTexto(nodo: React.ReactElement): Promise<string> {
  const { prelude } = await prerender(nodo);
  return new Response(prelude).text();
}

describe("Interruptor", () => {
  it("es un switch con nombre accesible y refleja su estado", async () => {
    const encendido = await aTexto(<Interruptor aria-label="Backlinks" checked onCheckedChange={() => undefined} />);
    expect(encendido).toContain('role="switch"');
    expect(encendido).toContain('aria-label="Backlinks"');
    expect(encendido).toContain('aria-checked="true"');
    const apagado = await aTexto(<Interruptor aria-label="Backlinks" checked={false} onCheckedChange={() => undefined} />);
    expect(apagado).toContain('aria-checked="false"');
  });

  it("deshabilitado queda marcado y no es operable", async () => {
    const html = await aTexto(<Interruptor aria-label="Rastreador" checked={false} disabled />);
    expect(html).toMatch(/disabled/);
  });
});
