import type { SeoFeature } from "../../shared/seo";

/** La función de pago está apagada en esta web: no se reservó gasto ni se hizo ninguna petición. */
export class FeatureDisabledError extends Error {
  constructor(readonly feature: SeoFeature, readonly siteId: string) {
    super(`La función ${feature} está apagada en esta web.`);
    this.name = "FeatureDisabledError";
  }
}
