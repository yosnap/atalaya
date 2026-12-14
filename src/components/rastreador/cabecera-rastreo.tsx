import { Skeleton } from "@/components/ui/skeleton";
import { Play } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Confirmar } from "@/components/alertas/confirmar";
import { formatearEntero } from "@/components/seo/formato";
import { useEscrituraSeo } from "@/components/seo/use-escritura-seo";
import { seoAuditoriaQuery } from "@/lib/queries";
import { useCoste } from "@/lib/use-coste";
import type { RastreoElegibleUi } from "@/shared/rastreador-ui";
import { AvisoRastreoNoDisponible } from "./aviso-rastreo-no-disponible";
import { SelectorRastreo } from "./selector-rastreo";
import { estimateAuditUsd } from "@/server/seo/prices";
import { solicitarAuditoria } from "@/server/ui/seo-functions";

const FECHA = new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeStyle: "short" });

/** Fecha del último rastreo con detalle y botón «Lanzar rastreo» (solo gestores): confirma con el coste estimado. */
export function CabeceraRastreo({ siteId, dominio, finishedAt, puedeGestionar, moduloActivo, rastreos, rastreoActivo, noDisponible, onRastreo }: { siteId: string; dominio: string; finishedAt: string | null; puedeGestionar: boolean; moduloActivo: boolean; rastreos: RastreoElegibleUi[]; rastreoActivo: string | null; noDisponible: boolean; onRastreo: (id: string) => void }) {
  const coste = useCoste();
  const auditoria = useQuery({ ...seoAuditoriaQuery(siteId), enabled: puedeGestionar && moduloActivo });
  const pedir = useEscrituraSeo<void, unknown>(siteId, () => solicitarAuditoria({ data: { siteId } }), "Rastreo solicitado. Tarda unos minutos.", "No hemos podido solicitar el rastreo. Inténtalo de nuevo.");
  const datos = auditoria.data;
  const estimado = datos ? estimateAuditUsd(datos.ajustes.auditMaxPages, datos.ajustes.auditJavascript) : 0;
  return (
    <div className="flex flex-col gap-3">
      {noDisponible ? <AvisoRastreoNoDisponible /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-tenue">
          {dominio}
          {finishedAt ? <> · rastreo del {FECHA.format(new Date(finishedAt))}</> : " · sin rastreos con detalle todavía"}
        </p>
        {rastreos.length > 1 ? <SelectorRastreo rastreos={rastreos} activo={rastreoActivo} onElegir={onRastreo} /> : null}
        {puedeGestionar && moduloActivo && datos ? (
          datos.enCurso ? (
            <div role="status" className="flex items-center gap-3 text-tenue"><span>Hay un rastreo en curso.</span><Skeleton className="h-4 w-24" aria-hidden="true" /></div>
          ) : !datos.cuentaLista ? (
            <p className="text-tenue" role="status">Conecta la cuenta de Datos SEO avanzados en Integraciones para poder rastrear.</p>
          ) : (
            <Confirmar
              etiqueta="Lanzar rastreo"
              icono={<Play className="size-4" aria-hidden="true" />}
              titulo="Lanzar un rastreo"
              descripcion={`Se rastrearán hasta ${formatearEntero(datos.ajustes.auditMaxPages)} páginas${datos.ajustes.auditJavascript ? " cargando JavaScript" : ""}. Coste estimado: ${coste(estimado).texto}. Cuenta contra el presupuesto SEO del mes y, si no cabe, no se lanza.`}
              accion="Lanzar"
              pendiente={pedir.mutacion.isPending}
              onConfirmar={() => pedir.mutacion.mutate()}
            />
          )
        ) : null}
      </div>
    </div>
  );
}
