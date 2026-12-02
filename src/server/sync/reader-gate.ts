import { isModuleActive, type Database } from "../db";
import type { ConnectorScope } from "../connectors/connector";
import type { SourceReader } from "../connectors/source-reader";

/**
 * Un lector puede salir a la red si su módulo o alguno de los módulos con los que comparte la fuente
 * está activo en el espacio y la web. Con todos apagados no sale nada.
 */
export async function isReaderActive(db: Database, scope: ConnectorScope, lector: Pick<SourceReader<unknown>, "module" | "sharedWith">): Promise<boolean> {
  for (const module of [lector.module, ...(lector.sharedWith ?? [])]) {
    if (await isModuleActive(db, { ...scope, module })) return true;
  }
  return false;
}
