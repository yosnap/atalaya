/**
 * Módulos del producto. Viven aquí, no en el esquema, para que el cliente pueda importarlos sin arrastrar la base de
 * datos al paquete del navegador.
 */
import type { ConnectionSource } from "./connection-sources";

export const MODULES = ["seo", "analiticas", "campanas"] as const;
export type ModuleName = (typeof MODULES)[number];

/**
 * Módulo al que pertenece cada fuente de lectura. Es un mapa total sobre las conexiones: si se añade una
 * fuente nueva, el compilador obliga a clasificarla aquí. GTM no escribe métricas de ningún módulo (mide
 * etiquetas), así que no aparece: quien lo necesite lo trata como caso aparte.
 */
export const MODULE_SOURCES: Record<Exclude<ConnectionSource, "gtm">, ModuleName> = {
  ga4: "analiticas",
  clarity: "analiticas",
  cloudflare: "analiticas",
  search_console: "seo",
  google_ads: "campanas",
  meta_ads: "campanas",
  tiktok_ads: "campanas",
};

/** El módulo de una fuente, o `null` si no pertenece a ninguno (GTM). */
export function moduleOfSource(source: ConnectionSource): ModuleName | null {
  return source === "gtm" ? null : MODULE_SOURCES[source];
}
