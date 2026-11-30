import { AsyncLocalStorage } from "node:async_hooks";
import type { Database } from "../db";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

const almacen = new AsyncLocalStorage<Transaction>();

/** Transacción en curso en este flujo asíncrono, si la hay (la abre el adaptador de Better Auth). */
export function currentTransaction(): Transaction | undefined {
  return almacen.getStore();
}

/**
 * Envuelve la base de datos para que cada transacción quede accesible desde los hooks de
 * Better Auth, que no reciben el manejador SQL. Así el cierre del registro se escribe en la
 * misma transacción que el usuario: o entran los dos, o ninguno.
 */
export function trackTransactions(db: Database): Database {
  return new Proxy(db, {
    get(objetivo, propiedad) {
      if (propiedad === "transaction") {
        return (callback: (tx: Transaction) => Promise<unknown>, ...resto: unknown[]) =>
          (objetivo.transaction as (...args: unknown[]) => Promise<unknown>)(
            (tx: Transaction) => almacen.run(tx, () => callback(tx)),
            ...resto,
          );
      }
      const valor = Reflect.get(objetivo, propiedad, objetivo) as unknown;
      return typeof valor === "function" ? (valor as (...args: unknown[]) => unknown).bind(objetivo) : valor;
    },
  });
}

/** La transacción en curso si la hay; si no, la base de datos. Evita pedir una segunda conexión dentro de una transacción. */
export function activeDb(db: Database): Database {
  return (currentTransaction() as unknown as Database | undefined) ?? db;
}
