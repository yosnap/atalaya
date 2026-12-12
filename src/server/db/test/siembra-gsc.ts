import { getDatabase } from "../connection";
import { claveCache, leerConCache, type LecturaCruda, type OpcionesClaveGsc, type PropiedadCache } from "../../seo/gsc-cache";

/** Siembra en la caché de Search Console una lectura (con el rol web, como lo hace la aplicación) para pruebas de extremo a extremo. */
export async function sembrarLecturaGsc(ids: { workspaceId: string; siteId: string }, propiedad: PropiedadCache, periodo: { from: string; to: string }, dimensiones: string[], lectura: LecturaCruda, ahora: Date, opciones: OpcionesClaveGsc = {}): Promise<void> {
  await leerConCache(getDatabase("web"), ids, claveCache(propiedad, periodo, dimensiones, opciones), async () => lectura, () => ahora);
}
