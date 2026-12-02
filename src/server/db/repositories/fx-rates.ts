import { and, between, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { currencyCodeSchema } from "../../../shared/campaigns";
import type { Database } from "../connection";
import { fxRateDaily } from "../schema/campaigns";

const tipo = z.strictObject({
  rateDate: z.iso.date(),
  currencyCode: currencyCodeSchema,
  /** Unidades de la moneda por 1 EUR, como texto decimal. */
  eurRate: z.string().regex(/^[0-9]{1,10}(\.[0-9]{1,8})?$/).refine((valor) => Number(valor) > 0, "El tipo debe ser mayor que cero."),
});
export type FxRateInput = z.input<typeof tipo>;

/** Tipos de cambio diarios del BCE. Datos públicos: no llevan espacio de trabajo. */
export function createFxRatesRepository(db: Database) {
  return {
    /** Guarda los tipos que falten; los que ya existen no se pisan. Devuelve cuántos se insertaron. */
    async saveMissing(entradas: FxRateInput[]): Promise<number> {
      if (entradas.length === 0) return 0;
      const validas = entradas.map((entrada) => tipo.parse(entrada));
      const filas = await db.insert(fxRateDaily).values(validas).onConflictDoNothing().returning({ rateDate: fxRateDaily.rateDate });
      return filas.length;
    },

    /** Tipo de ese día y moneda, como texto decimal; `undefined` si no existe (nunca se arrastra otro día). */
    async rateFor(rateDate: string, currencyCode: string): Promise<string | undefined> {
      const [fila] = await db
        .select({ eurRate: fxRateDaily.eurRate })
        .from(fxRateDaily)
        .where(and(eq(fxRateDaily.rateDate, rateDate), eq(fxRateDaily.currencyCode, currencyCode)));
      return fila?.eurRate;
    },

    /** Tipos de varias monedas publicados entre dos fechas (ambas incluidas). */
    async ratesBetween(from: string, to: string, currencies: string[]): Promise<{ rateDate: string; currencyCode: string; eurRate: string }[]> {
      if (currencies.length === 0) return [];
      return db
        .select({ rateDate: fxRateDaily.rateDate, currencyCode: fxRateDaily.currencyCode, eurRate: fxRateDaily.eurRate })
        .from(fxRateDaily)
        .where(and(between(fxRateDaily.rateDate, from, to), inArray(fxRateDaily.currencyCode, currencies)));
    },

    /** Tipos de varias monedas en un día. */
    async ratesForDay(rateDate: string, currencies: string[]): Promise<Map<string, string>> {
      if (currencies.length === 0) return new Map();
      const filas = await db
        .select({ currencyCode: fxRateDaily.currencyCode, eurRate: fxRateDaily.eurRate })
        .from(fxRateDaily)
        .where(and(eq(fxRateDaily.rateDate, rateDate), inArray(fxRateDaily.currencyCode, currencies)));
      return new Map(filas.map((fila) => [fila.currencyCode, fila.eurRate]));
    },
  };
}
