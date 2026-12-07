import type { FindingSeverity } from "../../../shared/connection-sources";
import type { GtmLiveVersion } from "./queries";

/** Con tantas versiones creadas por encima de la publicada, se avisa de que la versión en vivo va atrasada. */
export const LIVE_VERSION_LAG_THRESHOLD = 5;
export const MAX_ELEMENT_NAME = 200;

export const FINDING_CODES = ["etiqueta_sin_activador", "consentimiento_ausente", "cambios_sin_publicar", "version_en_vivo_atrasada"] as const;
export type FindingCode = (typeof FINDING_CODES)[number];

/** Hallazgo de una regla. `elementName` es texto de GTM (dato externo): nunca se usa en frases del servidor. */
export interface DetectedFinding {
  code: FindingCode;
  /** Identidad estable del elemento: `tag:<id>`, `workspace:<id>` o `contenedor`. */
  element: string;
  severity: FindingSeverity;
  elementName: string | null;
  /** Qué se comprobó y qué se encontró, en una frase: el «por qué» del hallazgo. */
  detalle: string;
}

export interface WorkspaceChanges {
  workspaceId: string;
  name: string;
  changes: number;
}

export interface GtmSnapshot {
  live: GtmLiveVersion;
  latestVersionId: string;
  workspaces: WorkspaceChanges[];
}

/** Texto externo apto para guardar: sin caracteres de control ni saltos de línea y de longitud acotada. */
export function externalName(valor: string | undefined): string | null {
  // eslint-disable-next-line no-control-regex -- se eliminan a propósito los caracteres de control del texto externo
  const limpio = (valor ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim().slice(0, MAX_ELEMENT_NAME);
  return limpio === "" ? null : limpio;
}

/**
 * Reglas de la auditoría sobre una lectura del contenedor. Es una función pura: mismo contenedor, mismos
 * hallazgos con el mismo código y elemento. La API de GTM no expone quién publicó la versión en vivo ni
 * cuándo, así que «atrasada» se mide en versiones creadas por encima de la publicada, no en tiempo.
 */
export function auditSnapshot(snapshot: GtmSnapshot): DetectedFinding[] {
  const hallazgos: DetectedFinding[] = [];
  const { live } = snapshot;
  const activas = live.tag.filter((t) => !t.paused);

  // Una etiqueta sin activador propio puede dispararse por secuencia de etiquetas (preparación o cierre de
  // otra) o manualmente (p. ej. con un evento enviado desde el código): lo primero se descarta; lo segundo no
  // se puede ver desde la API, por eso la gravedad es «aviso» y no «alto».
  const enSecuencia = new Set(live.tag.flatMap((t) => [...t.setupTag, ...t.teardownTag].map((s) => s.tagName).filter((n): n is string => !!n)));
  for (const t of activas) {
    if (t.firingTriggerId.length === 0 && !enSecuencia.has(t.name)) {
      hallazgos.push({
        code: "etiqueta_sin_activador",
        element: `tag:${t.tagId}`,
        severity: "aviso",
        elementName: externalName(t.name),
        detalle: `La etiqueta no tiene ningún activador propio y ninguna otra la dispara por secuencia. Revisadas ${activas.length} etiquetas activas.`,
      });
    }
  }

  // Modo de consentimiento: hay dos formas habituales de configurarlo y basta con una.
  //  1. Etiquetas con comprobaciones de consentimiento (`consentSettings.consentStatus = "needed"`), que es lo
  //     que se hace desde la vista de consentimiento de GTM.
  //  2. Un activador de inicialización de consentimiento (`consentInit`) usado por alguna etiqueta activa.
  // Antes solo se miraba la segunda, así que un contenedor bien configurado por la primera salía como «sin modo
  // de consentimiento».
  const inicializacion = new Set(live.trigger.filter((g) => g.type === "consentInit").map((g) => g.triggerId));
  const cuantasComprobaciones = activas.filter((t) => (t.consentSettings?.consentStatus ?? "notSet") === "needed").length;
  const cuantasInicializacion = activas.filter((t) => t.firingTriggerId.some((g) => inicializacion.has(g))).length;
  if (activas.length > 0 && cuantasComprobaciones === 0 && cuantasInicializacion === 0) {
    // Es un aviso, no un error: esta comprobación solo ve la configuración de GTM. Un CMP que llame a
    // `gtag('consent', …)` desde el código de la web, o desde plantillas, deja las etiquetas en `notSet` y aquí no
    // se puede distinguir, así que se informa de lo que hay, sin acusar.
    hallazgos.push({
      code: "consentimiento_ausente",
      element: "contenedor",
      severity: "aviso",
      elementName: null,
      detalle:
        `GTM no declara consentimiento: de ${activas.length} ${activas.length === 1 ? "etiqueta activa" : "etiquetas activas"}, ` +
        `${activas.length} ${activas.length === 1 ? "está marcada" : "están marcadas"} como «no requiere consentimiento» y no hay ` +
        `activadores propios (${live.trigger.length}) ni activador de inicialización de consentimiento. Si el aviso de cookies ` +
        `de tu web llama a \`consent update\` desde el código, GTM no lo refleja aquí y este aviso no aplica a tu caso.`,
    });
  }

  for (const w of snapshot.workspaces) {
    if (w.changes > 0) {
      hallazgos.push({
        code: "cambios_sin_publicar",
        element: `workspace:${w.workspaceId}`,
        severity: "aviso",
        elementName: externalName(w.name),
        detalle: `El espacio de trabajo tiene ${w.changes} ${w.changes === 1 ? "cambio" : "cambios"} sin publicar.`,
      });
    }
  }

  if (Number(snapshot.latestVersionId) - Number(live.containerVersionId) >= LIVE_VERSION_LAG_THRESHOLD) {
    hallazgos.push({
      code: "version_en_vivo_atrasada",
      element: "contenedor",
      severity: "info",
      elementName: null,
      detalle: `La última versión es la ${snapshot.latestVersionId} y en vivo está publicada la ${live.containerVersionId}: ${Number(snapshot.latestVersionId) - Number(live.containerVersionId)} versiones por encima.`,
    });
  }
  return hallazgos;
}
