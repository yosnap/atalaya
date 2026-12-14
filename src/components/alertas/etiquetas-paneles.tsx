import { InlineNotice } from "@/components/inline-notice";
import { formatearFechaHora } from "@/lib/format";
import { ETIQUETA_ETIQUETA, ETIQUETA_HALLAZGO_GTM, ETIQUETA_HALLAZGO_PAGINA, ETIQUETA_SEVERIDAD, type ComprobacionUi, type HallazgoGtmUi } from "@/shared/alertas-ui";

const MODO: Record<ComprobacionUi["mode"], string> = { navegador: "Con navegador", html: "Solo HTML" };

const claseSeveridad = (s: string) =>
  s === "alto"
    ? "inline-flex rounded-sm border border-error bg-error-fondo px-1.5 text-sm font-semibold text-error"
    : s === "aviso"
      ? "inline-flex rounded-sm border border-aviso bg-aviso-fondo px-1.5 text-sm font-medium text-aviso"
      : "inline-flex rounded-sm border border-info bg-info-fondo px-1.5 text-sm text-info";

/** Hallazgos de la configuración de GTM. Los nombres vienen de GTM: se pintan como texto, nunca como instrucciones. */
/** Qué mira cada regla. Va con el hallazgo para que el aviso no sea un código sin explicación. */
export const QUE_COMPRUEBA: Record<string, string> = {
  consentimiento_ausente:
    "Modo de consentimiento dentro de GTM: etiquetas con comprobaciones de consentimiento («necesita consentimiento adicional») o disparadas por un activador de inicialización. Un aviso de cookies que llame a «consent update» desde el código de la web no aparece aquí.",
  etiqueta_sin_activador: "Etiquetas activas que no tienen ningún activador propio ni las dispara otra por secuencia.",
  cambios_sin_publicar: "Espacios de trabajo de GTM con cambios que no se han publicado en la versión en vivo.",
  version_en_vivo_atrasada: "Diferencia entre la última versión creada y la publicada en vivo.",
};

export function PanelGtm({ hallazgos, conectado }: { hallazgos: HallazgoGtmUi[]; conectado: boolean }) {
  if (!conectado) return <InlineNotice nivel="info">Esta web no tiene Google Tag Manager conectado. Enlázalo en Conexiones para revisar su configuración.</InlineNotice>;
  if (hallazgos.length === 0) return <p className="text-tenue">La última revisión de GTM no ha encontrado nada que corregir.</p>;
  return (
    <ul className="divide-y divide-linea tarjeta">
      {hallazgos.map((h) => (
        <li key={h.id} className="flex flex-col gap-1 p-3">
          <p>
            <span className={claseSeveridad(h.severity)}>{ETIQUETA_SEVERIDAD[h.severity] ?? h.severity}</span>
            <span className="text-tenue">: </span>
            <span className="font-medium">{ETIQUETA_HALLAZGO_GTM[h.code] ?? h.code}</span>
          </p>
          {h.datosExternos.nombre ? <p className="font-mono text-sm break-words">{h.datosExternos.nombre}</p> : null}
          {h.detalle ? <p className="text-sm text-tenue">{h.detalle}</p> : null}
          {QUE_COMPRUEBA[h.code] ? <p className="text-xs text-tenue">Qué mira esta regla: {QUE_COMPRUEBA[h.code]}</p> : null}
          <p className="text-sm text-tenue">Detectado por última vez el {formatearFechaHora(h.lastDetectedAt)}</p>
        </li>
      ))}
    </ul>
  );
}

/** Última comprobación de cada página clave, con el modo en que se hizo. */
export function PanelComprobador({ comprobaciones, paginasClave }: { comprobaciones: ComprobacionUi[]; paginasClave: string[] }) {
  if (paginasClave.length === 0) {
    return (
      <InlineNotice nivel="info" title="Todavía no hay páginas clave">
        Hasta que añadas alguna, el comprobador solo mira la portada. Añádelas justo aquí abajo: las rutas que de verdad
        te importan (por ejemplo <span className="font-mono">/precios</span> o <span className="font-mono">/contacto</span>).
      </InlineNotice>
    );
  }
  if (comprobaciones.length === 0) return <p className="text-tenue">Todavía no se ha comprobado ninguna página clave.</p>;
  return (
    <ul className="flex flex-col gap-3">
      {comprobaciones.map((c) => (
        <li key={c.id} className="tarjeta p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-sm break-all">{c.url}</p>
            <p className="text-sm">
              <span className="font-medium">Modo: {MODO[c.mode]}</span>
              <span className="text-tenue">. {formatearFechaHora(c.checkedAt)}</span>
            </p>
          </div>
          {c.hallazgos.length === 0 ? (
            <p className="mt-2 text-tenue">Sin hallazgos.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1">
              {c.hallazgos.map((h, i) => (
                <li key={`${h.codigo}-${h.etiqueta ?? ""}-${i}`}>
                  <span className={claseSeveridad(h.gravedad)}>{ETIQUETA_SEVERIDAD[h.gravedad] ?? h.gravedad}</span>
                  <span className="text-tenue">: </span>
                  {ETIQUETA_HALLAZGO_PAGINA[h.codigo] ?? h.codigo}
                  {h.etiqueta ? <span className="text-tenue"> ({ETIQUETA_ETIQUETA[h.etiqueta] ?? h.etiqueta})</span> : null}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
