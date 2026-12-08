import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InlineNotice } from "@/components/inline-notice";
import { useEscrituraSeo } from "@/components/seo/use-escritura-seo";
import { generarPlanAsesorFn, guardarChatComoPlanFn, seguirPlanEnChatFn } from "@/server/ui/asesor-functions";
import { MENSAJE_MOTIVO, type AsesorUi } from "@/shared/asesor-ui";
import { BarraHilos } from "@/components/asesor/barra-hilos";
import { Conversacion } from "@/components/asesor/conversacion";
import { FrescuraAsesor } from "@/components/asesor/frescura-asesor";
import { PlanesGuardados } from "@/components/asesor/planes-guardados";

/**
 * Asesor SEO con IA: conversaciones guardadas y plan a demanda, sobre los datos ya leídos. El contenedor decide
 * qué se muestra y el hilo abierto va en la URL (`?hilo=`); cada pieza vive en `src/components/asesor/`.
 */
export function Asesor({ siteId, datos, hiloAbierto }: { siteId: string; datos: AsesorUi; hiloAbierto: (id: string | undefined) => void }) {
  const sinPermiso = !datos.puedeGestionar;
  const apagado = !datos.estado.chat && !datos.estado.plan;
  const { mutacion: seguir } = useEscrituraSeo(
    siteId,
    (valores: { siteId: string; planId: string }) => seguirPlanEnChatFn({ data: valores }),
    "Chat abierto con el plan.",
    "No hemos podido abrir el chat con ese plan.",
    (r) => hiloAbierto(r.threadId),
  );
  const { mutacion: congelar } = useEscrituraSeo(
    siteId,
    (valores: { siteId: string; threadId: string }) => guardarChatComoPlanFn({ data: valores }),
    "Conversación guardada como plan.",
    "No hemos podido guardar la conversación como plan.",
  );
  const { mutacion: plan } = useEscrituraSeo(
    siteId,
    (valores: { siteId: string }) => generarPlanAsesorFn({ data: valores }),
    "Plan generado y guardado.",
    "No hemos podido generar el plan.",
    (r) => globalThis.setTimeout(() => hiloAbierto(r.threadId), 0),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-tenue">
          Tus llamadas de hoy: <strong>{datos.consumo.usadas}</strong> de {datos.consumo.tope}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" disabled={sinPermiso || !datos.estado.plan || plan.isPending} onClick={() => plan.mutate({ siteId })}>
            {plan.isPending ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
            Generar plan SEO
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={sinPermiso || !datos.hilo || datos.hilo.superficie !== "chat" || datos.hilo.mensajes.length === 0 || congelar.isPending}
            onClick={() => datos.hilo && congelar.mutate({ siteId, threadId: datos.hilo.id })}
          >
            {congelar.isPending ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
            Guardar este chat como plan
          </Button>
        </div>
      </div>

      <PlanesGuardados
        siteId={siteId}
        planes={datos.planes}
        sinPermiso={sinPermiso}
        chatActivo={datos.estado.chat}
        siguiendoPendiente={seguir.isPending}
        alSeguir={(planId) => seguir.mutate({ siteId, planId })}
      />

      {apagado ? (
        <InlineNotice nivel="aviso" title="El asesor no puede responder ahora">
          <p>{MENSAJE_MOTIVO[datos.estado.motivo ?? "credenciales"]}</p>
          <p>El historial y los planes guardados siguen disponibles para consulta.</p>
        </InlineNotice>
      ) : null}
      {datos.fuentes.length > 0 ? <FrescuraAsesor fuentes={datos.fuentes} periodo={datos.periodo} /> : null}

      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        <BarraHilos siteId={siteId} hilos={datos.hilos} sinPermiso={sinPermiso} alBorrar={hiloAbierto} />
        {/* La clave reinicia el formulario al cambiar de hilo (regla de reset con `key`, sin efectos). */}
        <Conversacion
          key={datos.hilo?.id ?? "sin-hilo"}
          siteId={siteId}
          hilo={datos.hilo}
          chatActivo={datos.estado.chat}
          enVivo={datos.estado.chatStream}
          sinPermiso={sinPermiso}
          hiloAbierto={hiloAbierto}
        />
      </div>
    </div>
  );
}