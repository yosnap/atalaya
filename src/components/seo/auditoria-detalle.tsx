import { useCoste } from "@/lib/use-coste";
import { InlineNotice } from "@/components/inline-notice";
import type { AuditoriaDetalleUi } from "@/server/ui/seo-functions";
import { descripcionErrorAuditoria } from "@/shared/seo";
import { ETIQUETA_ESTADO_AUDITORIA, formatearDia, formatearEntero } from "./formato";
import { InsigniaGravedad } from "./problemas";

/** Cuánto tardó una auditoría, de `requestedAt` a `finishedAt`; null si aún no termina. */
function duracion(requestedAt: string, finishedAt: string | null): string | null {
  if (finishedAt === null) return null;
  const minutos = Math.round((new Date(finishedAt).getTime() - new Date(requestedAt).getTime()) / 60_000);
  if (minutos < 1) return "Menos de un minuto";
  if (minutos < 60) return `${formatearEntero(minutos)} min`;
  return `${formatearEntero(Math.floor(minutos / 60))} h ${formatearEntero(minutos % 60)} min`;
}

const ETIQUETA_ESTADO_PROBLEMA: Record<string, string> = { resuelto: "resuelto", ignorado: "ignorado" };

/** El detalle de una auditoría: sus datos, el error en claro si falló y los problemas que encontró. */
export function AuditoriaDetalle({ datos }: { datos: AuditoriaDetalleUi }) {
  const coste = useCoste();
  if (datos.auditoria === null) {
    return datos.moduloActivo ? (
      <InlineNotice nivel="aviso" title="Auditoría no encontrada">
        <p>Esta auditoría no existe o pertenece a otra web.</p>
      </InlineNotice>
    ) : null;
  }
  const a = datos.auditoria;
  const error = a.errorCode === null ? null : descripcionErrorAuditoria(a.errorCode);
  const dur = duracion(a.requestedAt, a.finishedAt);
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="datos-de-la-auditoria" className="flex flex-col gap-3">
        <h3 id="datos-de-la-auditoria" className="text-base font-semibold">Datos de la auditoría</h3>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
          <div>
            <dt className="text-tenue">Estado</dt>
            <dd className="font-medium">{ETIQUETA_ESTADO_AUDITORIA[a.status] ?? a.status}</dd>
          </div>
          <div>
            <dt className="text-tenue">Puntuación de salud</dt>
            <dd className="font-medium">{a.healthScore === null ? "Sin dato" : formatearEntero(a.healthScore)}</dd>
          </div>
          <div>
            <dt className="text-tenue">Páginas rastreadas</dt>
            <dd className="font-medium">
              {formatearEntero(a.pagesCrawled)} de {formatearEntero(a.maxPages)}
            </dd>
          </div>
          <div>
            <dt className="text-tenue">Coste</dt>
            <dd className="font-medium">{coste(Number(a.costUsd)).texto}</dd>
          </div>
          <div>
            <dt className="text-tenue">Solicitada</dt>
            <dd className="font-medium">{formatearDia(a.requestedAt.slice(0, 10))}</dd>
          </div>
          {dur === null ? null : (
            <div>
              <dt className="text-tenue">Duración</dt>
              <dd className="font-medium">{dur}</dd>
            </div>
          )}
        </dl>
        {error === null ? null : (
          <InlineNotice nivel="error" title={error.etiqueta}>
            <p>
              {error.explicacion ?? "Este error no está catalogado."}{" "}
              {a.errorCode === null ? null : <span className="text-tenue">Código técnico: {a.errorCode}.</span>}
            </p>
          </InlineNotice>
        )}
      </section>
      <section aria-labelledby="problemas-encontrados" className="flex flex-col gap-3">
        <h3 id="problemas-encontrados" className="text-base font-semibold">Problemas que encontró ({formatearEntero(datos.problemas.length)})</h3>
        {datos.problemas.length === 0 ? (
          <p className="text-tenue">Esta auditoría no encontró problemas.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {datos.problemas.map((p) => {
              return (
                <li key={p.id} className="rounded-sm border border-linea px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <InsigniaGravedad severity={p.severity} />
                    <span className="font-medium">{p.titulo}</span>
                    {p.status === "abierto" ? null : <span className="text-tenue">({ETIQUETA_ESTADO_PROBLEMA[p.status] ?? p.status})</span>}
                  </div>
                  <p className="mt-1 break-all text-tenue">{p.datosExternos.url}</p>
                </li>
              );
            })}
          </ul>
        )}
        {datos.truncado ? <p className="text-tenue">Se muestran los primeros {formatearEntero(datos.problemas.length)}; puede haber más.</p> : null}
      </section>
    </div>
  );
}