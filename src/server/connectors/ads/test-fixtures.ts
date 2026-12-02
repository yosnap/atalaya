import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Lee un fixture de `fixtures/campanas/` y devuelve su cuerpo como texto, tal y como lo serviría la plataforma. */
export function adsFixture(ruta: string): string {
  const bruto = readFileSync(join(process.cwd(), "fixtures", "campanas", ruta), "utf8");
  if (ruta.endsWith(".xml")) return bruto;
  return JSON.stringify((JSON.parse(bruto) as { cuerpo: unknown }).cuerpo);
}
