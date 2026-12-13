import { prerender } from "react-dom/static";
import { describe, expect, it } from "vitest";
import type { FilaEnlaceUi, FilaImagenUi } from "@/shared/rastreador-destinos";
import { EnlaceTabla, ImagenTabla, problemasEnlace, problemasImagen } from "./destino-tablas";

async function aHtml(nodo: React.ReactElement): Promise<string> {
  const { prelude } = await prerender(nodo);
  return new Response(prelude).text();
}

const enlace: FilaEnlaceUi = { id: "1", url: "https://otra.com/<b onmouseover=x>", tipo: "enlace", ambito: "externo", esquema: "https", usos: 3, usosNofollow: 1, usosAnclaVacia: 1, roto: false, statusCode: 404 };
const imagen: FilaImagenUi = { id: "2", url: "https://cdn.ajeno.com/foto.png", ambito: "externo", formato: "png", usos: 2, usosSinAlt: 2, sizeBytes: 900_000, roto: false, statusCode: 200, width: null, height: null };

describe("tablas de enlaces e imágenes", () => {
  it("el destino hostil sale escapado y la imagen externa nunca se carga", async () => {
    const html = await aHtml(<><EnlaceTabla filas={[enlace]} onOrigen={() => undefined} /><ImagenTabla filas={[imagen]} onOrigen={() => undefined} /></>);
    expect(html).not.toMatch(/<img/i);
    expect(html).not.toMatch(/<b onmouseover/i);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noreferrer noopener"');
  });

  it("deriva las insignias de problema de los recuentos", () => {
    expect(problemasEnlace(enlace)).toEqual(["Roto (404)", "Ancla vacía"]);
    expect(problemasImagen(imagen)).toEqual(["Falta alt", "Dimensiones faltantes", "Pesada"]);
  });
});
