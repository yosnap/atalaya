import { Link } from "@tanstack/react-router";
import { CircleAlert, CircleCheck, CircleX, Clock, Settings } from "lucide-react";
import { Tarjeta, Dato } from "@/components/panel/tarjeta";
import { Segmentado } from "@/components/ui/segmentado";
import type { UptimeUi } from "@/server/ui/disponibilidad-functions";
import { ETIQUETA_RANGO_UPTIME, RANGOS_UPTIME, type RangoUptime } from "@/shared/disponibilidad";
import { formatearDuracion, formatearInstante, formatearMs, formatearPorcentaje } from "./formato";
import { UptimeGrafica } from "./uptime-grafica";

const ESTADO = {
  operativa: { texto: "Operativa", tono: "positivo" as const, Icono: CircleCheck },
  operativa_con_fallos: { texto: "Operativa, con fallos recientes", tono: "atencion" as const, Icono: CircleAlert },
  caida: { texto: "Caída", tono: "error" as const, Icono: CircleX },
  sin_datos: { texto: "Sin comprobaciones", tono: "normal" as const, Icono: Clock },
};

/** Uptime de la web: estado, cifras del periodo, gráfica, últimas comprobaciones e incidentes. */
export function UptimeWeb({ siteId, datos, onRango }: { siteId: string; datos: UptimeUi; onRango: (rango: RangoUptime) => void }) {
  const estado = ESTADO[datos.estado];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex min-h-8 items-center gap-1.5 rounded-md border px-2.5 text-sm font-semibold ${datos.estado === "caida" ? "border-error bg-error-fondo text-error" : datos.estado === "operativa" ? "border-positivo bg-positivo-fondo text-positivo" : datos.estado === "operativa_con_fallos" ? "border-aviso bg-aviso-fondo text-aviso" : "border-linea-fuerte text-tenue"}`}>
            <estado.Icono className="size-4" aria-hidden="true" />
            {estado.texto}
          </span>
          <span className="inline-flex min-h-8 items-center rounded-md border border-linea px-2.5 text-sm text-tenue">Cada {datos.intervaloMinutos} min</span>
          {datos.puedeGestionar ? (
            <Link to="/webs/$webId/configuracion" params={{ webId: siteId }} search={{ pestana: "uptime" }} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md px-2 text-sm text-tenue hover:bg-hover hover:text-texto">
              <Settings className="size-4" aria-hidden="true" />
              Cambiar intervalo
            </Link>
          ) : null}
        </div>
        <Segmentado etiqueta="Periodo" value={datos.rango} onValueChange={onRango} opciones={RANGOS_UPTIME.map((r) => ({ value: r, etiqueta: ETIQUETA_RANGO_UPTIME[r] }))} />
      </div>

      <section aria-label="Resumen de disponibilidad" className="tarjeta grid grid-cols-2 lg:grid-cols-4">
        <Dato rotulo="Estado actual" cifra={estado.texto} tono={estado.tono} detalle={datos.estado === "caida" ? "Hay un incidente abierto" : datos.estado === "operativa_con_fallos" ? "La última comprobación falló; aún no hay incidente" : undefined} />
        <Dato rotulo={`Uptime a ${ETIQUETA_RANGO_UPTIME[datos.rango]}`} cifra={formatearPorcentaje(datos.uptime)} proporcion={datos.uptime ?? undefined} tono={datos.uptime !== null && datos.uptime < 99 ? "atencion" : "normal"} />
        <Dato rotulo="Respuesta promedio" cifra={formatearMs(datos.respuestaMs)} />
        <Dato rotulo="Última comprobación" cifra={datos.ultima ? formatearInstante(datos.ultima.checkedAt) : "Sin dato"} detalle={datos.ultima ? (datos.ultima.ok ? "Correcta" : (datos.ultima.error ?? "Fallida")) : undefined} />
      </section>

      <p className="text-sm text-tenue" data-testid="uptime-criterio">
        Cuenta como que la web responde cualquier respuesta 2xx o 3xx, y también 401, 403 y 429 (la web está viva aunque un cortafuegos o la autenticación la frenen). Cuenta como caída un 404, cualquier otro 4xx, un 5xx, el tiempo agotado o un error de red. La sonda se identifica con el User-Agent «Atalaya/1.0 (+comprobacion-de-disponibilidad)».
      </p>

      <Tarjeta titulo="Comprobaciones y respuesta" detalle={`Fechas en tu zona horaria; guardadas en UTC. Periodo: ${ETIQUETA_RANGO_UPTIME[datos.rango]}.`}>
        <UptimeGrafica cubos={datos.cubos} />
      </Tarjeta>

      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta titulo="Últimas comprobaciones">
          {datos.recientes.length === 0 ? (
            <p className="p-4 text-tenue">Aún no hay comprobaciones. La primera llega en unos minutos.</p>
          ) : (
            <table className="tabla-densa w-full">
              <caption className="sr-only">Últimas comprobaciones de la web</caption>
              <thead>
                <tr>
                  <th scope="col">Cuándo</th>
                  <th scope="col">Resultado</th>
                  <th scope="col" className="text-right">Respuesta</th>
                </tr>
              </thead>
              <tbody>
                {datos.recientes.map((c) => (
                  <tr key={c.id}>
                    <th scope="row" className="font-mono font-normal">{formatearInstante(c.checkedAt)}</th>
                    <td className={c.ok ? "text-positivo" : "text-error"}>{c.ok ? `Correcta${c.statusCode ? ` (${c.statusCode})` : ""}` : (c.error ?? `Fallida${c.statusCode ? ` (${c.statusCode})` : ""}`)}</td>
                    <td className="text-right">{formatearMs(c.responseMs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Tarjeta>
        <Tarjeta titulo="Incidentes" detalle="Se abre uno tras 3 fallos seguidos y una segunda comprobación que lo confirma; se cierra con la primera correcta.">
          {datos.incidentes.length === 0 ? (
            <p className="p-4 text-tenue">Sin incidentes registrados.</p>
          ) : (
            <table className="tabla-densa w-full">
              <caption className="sr-only">Incidentes de disponibilidad</caption>
              <thead>
                <tr>
                  <th scope="col">Inicio</th>
                  <th scope="col">Duración</th>
                  <th scope="col">Motivo</th>
                </tr>
              </thead>
              <tbody>
                {datos.incidentes.map((i) => (
                  <tr key={i.id}>
                    <th scope="row" className="font-mono font-normal">{formatearInstante(i.openedAt)}</th>
                    <td className={i.closedAt ? undefined : "font-medium text-error"}>{i.closedAt ? formatearDuracion(i.openedAt, i.closedAt) : `${formatearDuracion(i.openedAt, null)} (abierto)`}</td>
                    <td>{i.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Tarjeta>
      </div>
    </div>
  );
}
