import type { SeoFeature } from "../../shared/seo";
import type { WorkspaceData } from "../db";

/** Estado de frescura de un bloque de datos que viene de una fuente externa. */
/** `apagada`: la función está desactivada para la web en Consumo; no es un fallo ni un dato viejo. */
/** `sin_configurar`: falta el requisito para leer esa fuente (cuenta, clave). No es un dato viejo: no hay fuente. */
export type FreshnessState = "al_dia" | "desfasado" | "error" | "sin_configurar" | "apagada";

export interface Freshness {
  estado: FreshnessState;
  /** Último día con datos, o `null` si nunca ha habido. */
  ultimoDia: string | null;
  /** Código del último error de lectura cuando el estado es `error`. */
  ultimoError: string | null;
}

/** Diferencia en días entre dos fechas `AAAA-MM-DD`. */
const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);

/**
 * Frescura de una fuente: `error` si su último trabajo de lectura falló, `desfasado` si el último día con datos
 * queda más atrás de `toleranciaDias` respecto a `referencia` (o no hay datos) y `al_dia` en otro caso. Así nunca
 * se muestra un valor viejo como si fuera actual.
 */
export async function sourceFreshness(
  data: WorkspaceData,
  siteId: string,
  entrada: { source: string; ultimoDia: string | null; referencia: string; toleranciaDias: number; funcion?: SeoFeature },
): Promise<Freshness> {
  if (entrada.funcion && !(await data.seoFeatures.isEnabled(siteId, entrada.funcion))) return { estado: "apagada", ultimoDia: entrada.ultimoDia, ultimoError: null };
  const [ultimo] = await data.syncJobs.list({ siteId, source: entrada.source, limit: 1 });
  if (ultimo?.status === "error" && ultimo.errorCode === "descartado_funcion_apagada") return { estado: "apagada", ultimoDia: entrada.ultimoDia, ultimoError: null };
  if (ultimo?.status === "error") return { estado: "error", ultimoDia: entrada.ultimoDia, ultimoError: ultimo.errorCode ?? "error_lectura" };
  const desfasado = entrada.ultimoDia === null || diasEntre(entrada.ultimoDia, entrada.referencia) > entrada.toleranciaDias;
  return { estado: desfasado ? "desfasado" : "al_dia", ultimoDia: entrada.ultimoDia, ultimoError: null };
}

