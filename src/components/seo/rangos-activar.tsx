import { Smartphone } from "lucide-react";
import { useState } from "react";
import { InlineNotice } from "@/components/inline-notice";
import { useCoste } from "@/lib/use-coste";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { activarDispositivoRango } from "@/server/ui/rangos-functions";
import type { CompromisoRangosUi } from "@/shared/rangos-ui";
import { compromisoProyectado, DATAFORSEO_SERP_USD_POR_PALABRA_Y_DIA } from "@/shared/ranks-calc";
import { SEO_MAX_ACTIVE_KEYWORDS } from "@/shared/seo";
import { ETIQUETA_DISPOSITIVO } from "./formato";
import { useEscrituraSeo } from "./use-escritura-seo";

/** Activa el seguimiento en el otro dispositivo tras enseñar cuánto compromete el mes; el servidor lo vuelve a comprobar. */
export function RangosActivar({ siteId, keywordId, palabra, destino, compromiso, apagada = false }: { siteId: string; keywordId: string; palabra: string; destino: "escritorio" | "movil"; compromiso: CompromisoRangosUi; apagada?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const coste = useCoste();
  const usd = (v: number) => coste(v).texto;
  const { mutacion, error } = useEscrituraSeo<string, { id: string }>(
    siteId,
    (id) => activarDispositivoRango({ data: { siteId, keywordId: id } }),
    `Seguimiento en ${ETIQUETA_DISPOSITIVO[destino]?.toLowerCase()} activado.`,
    "No hemos podido activar el dispositivo. Inténtalo de nuevo.",
    () => setAbierto(false),
  );
  const proyeccion = compromisoProyectado({ comprometidoUsd: compromiso.comprometidoUsd, palabrasTrasActivar: compromiso.palabrasActivas + 1, diasRestantes: compromiso.diasRestantes, presupuestoUsd: compromiso.presupuestoUsd });
  const topePalabras = compromiso.palabrasActivas >= SEO_MAX_ACTIVE_KEYWORDS;
  const cabe = proyeccion.cabe && !topePalabras && !apagada;
  const nombre = ETIQUETA_DISPOSITIVO[destino] ?? destino;
  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger render={<Button variant="secondary" size="sm" aria-label={`Activar ${nombre.toLowerCase()} para ${palabra}`} />}>
        <Smartphone className="size-4" aria-hidden="true" />
        Activar {nombre.toLowerCase()}
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Activar {nombre.toLowerCase()}</DialogTitle>
        <DialogDescription>
          {apagada ? (
            <>
              La lectura de posiciones está apagada en esta web. Enciéndela en Configuración, pestaña Consumo, para activar {nombre.toLowerCase()} en <span className="break-all font-medium">{palabra}</span>.
            </>
          ) : (
            <>
              Se leerá cada día la posición de <span className="break-all font-medium">{palabra}</span> también en {nombre.toLowerCase()}. Cuenta como otra palabra clave y se cobra aparte.
            </>
          )}
        </DialogDescription>
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 tabular-nums">
          <dt className="text-tenue">Coste diario añadido</dt>
          <dd>{usd(DATAFORSEO_SERP_USD_POR_PALABRA_Y_DIA)}</dd>
          <dt className="text-tenue">Comprometido este mes</dt>
          <dd>{usd(compromiso.comprometidoUsd)}</dd>
          <dt className="text-tenue">Previsto a fin de mes ({compromiso.diasRestantes} días)</dt>
          <dd>{usd(proyeccion.proyectadoUsd)}</dd>
          <dt className="text-tenue">Presupuesto del mes</dt>
          <dd>{usd(compromiso.presupuestoUsd)}</dd>
        </dl>
        {!cabe ? (
          <div className="mt-3">
            <InlineNotice nivel="error" title="No cabe">
              {apagada ? "La función de posiciones está apagada en esta web." : topePalabras ? `Ya sigues ${SEO_MAX_ACTIVE_KEYWORDS} palabras clave activas, el máximo. Quita alguna antes.` : "Con este dispositivo el gasto previsto pasaría del presupuesto del mes. Sube el presupuesto en Integraciones o quita palabras."}
            </InlineNotice>
          </div>
        ) : null}
        {error.general ? (
          <div className="mt-3">
            <InlineNotice nivel="error" title="No se ha activado">{error.general}</InlineNotice>
          </div>
        ) : null}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <DialogClose render={<Button variant="secondary" size="sm" />}>Cancelar</DialogClose>
          <Button size="sm" disabled={!cabe || mutacion.isPending} onClick={() => mutacion.mutate(keywordId)}>
            {mutacion.isPending ? "Activando…" : "Activar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
