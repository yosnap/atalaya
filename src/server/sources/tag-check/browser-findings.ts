import { CHECKED_TAGS, type TagFinding } from "../../../shared/tag-check";
import type { BrowserOutput } from "./browser-protocol";
import type { ExpectedTags } from "./checker";
import type { DetectedTags } from "./detect";

/** Hallazgo que acompaña a una página cuando el navegador no pudo confirmar si las etiquetas disparan. */
export const BROWSER_UNCONFIRMED_FINDING: TagFinding = { codigo: "navegador_no_confirmado", gravedad: "aviso" };

/**
 * Hallazgos de lo que el navegador vio disparar. Función pura sobre el resultado del hijo.
 * - Dispara: informativo (con sus identificadores como dato externo).
 * - Dispara en modo reducido (`gcs=G100` y similares): informativo, no es un fallo.
 * - No dispara y hay aviso de consentimiento: informativo, probablemente espera al consentimiento; no es grave.
 * - No dispara, sin aviso, y la etiqueta está instalada (o GTM la puede cargar): hallazgo alto.
 * Una etiqueta que no se espera ni está instalada no genera nada: la ausencia ya la dice la comprobación por HTML.
 */
export function analyzeBrowserResult(resultado: BrowserOutput, detectadas: DetectedTags, esperado: ExpectedTags): TagFinding[] {
  const hallazgos: TagFinding[] = [];
  for (const etiqueta of CHECKED_TAGS) {
    const visto = resultado.tags[etiqueta];
    const ids = visto.ids.length > 0 ? { datosExternos: { identificadores: visto.ids.slice(0, 20) } } : {};
    if (visto.fired) {
      hallazgos.push({ codigo: visto.consentDenied ? "etiqueta_consentimiento_reducido" : "etiqueta_dispara", gravedad: "info", etiqueta, ...ids });
      continue;
    }
    const cargable = detectadas[etiqueta].present || (etiqueta !== "gtm" && detectadas.gtm.present);
    if (!cargable && !esperado.expected[etiqueta]) continue;
    if (resultado.consentBanner) {
      hallazgos.push({ codigo: "etiqueta_no_dispara_por_consentimiento", gravedad: "info", etiqueta });
    } else if (cargable) {
      hallazgos.push({ codigo: "etiqueta_no_dispara", gravedad: "alto", etiqueta });
    }
  }
  return hallazgos;
}

