import type { SeoFeature } from "../../shared/seo";
import type { WorkspaceData } from "../db";

/** La función de pago está apagada en esta web: no se reservó gasto ni se hizo ninguna petición. */
export class FeatureDisabledError extends Error {
  constructor(readonly feature: SeoFeature, readonly siteId: string) {
    super(`La función ${feature} está apagada en esta web.`);
    this.name = "FeatureDisabledError";
  }
}

/**
 * Campo aditivo de las lecturas REST y MCP: `estado: "apagada"` cuando la función está apagada en la web, para que quien
 * lee distinga "no hay datos porque está apagada" de un error. Con la función encendida no añade nada.
 */
export async function estadoApagada(data: WorkspaceData, siteId: string, feature: SeoFeature): Promise<{ estado?: "apagada" }> {
  return (await data.seoFeatures.isEnabled(siteId, feature)) ? {} : { estado: "apagada" };
}
