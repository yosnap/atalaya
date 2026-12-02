import type { FxRateInput } from "../../db/repositories/fx-rates";

/**
 * Tipos de referencia del BCE: `<Cube time="AAAA-MM-DD"><Cube currency="USD" rate="1.05"/>...`. Se leen con un
 * analizador estricto de esas dos formas; cualquier otra cosa se ignora y una moneda o tipo no válidos se omiten.
 */
export function parseEcbRates(xml: string): FxRateInput[] {
  const tipos: FxRateInput[] = [];
  for (const dia of xml.matchAll(/<Cube\s+time="(\d{4}-\d{2}-\d{2})"\s*>([\s\S]*?)<\/Cube>/g)) {
    for (const t of dia[2]!.matchAll(/<Cube\s+currency="([A-Z]{3})"\s+rate="([0-9]{1,10}(?:\.[0-9]{1,8})?)"\s*\/>/g)) {
      if (Number(t[2]) > 0) tipos.push({ rateDate: dia[1]!, currencyCode: t[1]!, eurRate: t[2]! });
    }
  }
  return tipos;
}
