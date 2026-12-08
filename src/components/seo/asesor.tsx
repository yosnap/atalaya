import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ClipboardCopy, ExternalLink, Loader2, MessageSquarePlus, Send, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Confirmar } from "@/components/alertas/confirmar";
import { InlineNotice } from "@/components/inline-notice";
import { MENSAJE_MOTIVO, type AsesorUi } from "@/shared/asesor-ui";
import { AI_ADVISOR_CONTENT_MAX } from "@/shared/ai-advisor";
import { borrarHiloAsesor, generarPlanAsesorFn, guardarChatComoPlanFn, preguntarAsesor, seguirPlanEnChatFn } from "@/server/ui/asesor-functions";
import { formatearFechaHora } from "@/lib/format";
import { useEscrituraSeo } from "./use-escritura-seo";
import { MarkdownAsesor } from "@/components/asesor/markdown";

const ETIQUETA_FUENTE: Record<string, string> = {
  search_console: "Search Console",
  posiciones: "Posiciones",
  core_web_vitals: "Core Web Vitals",
};

const ETIQUETA_ESTADO: Record<string, string> = {
  al_dia: "Al día",
  desfasado: "Con retraso",
  error: "Con error",
  sin_datos: "Sin datos",
};

/** Aviso de frescura: si un dato va con retraso se dice antes de preguntar, no después. */
function Frescura({ fuentes, periodo }: { fuentes: AsesorUi["fuentes"]; periodo: AsesorUi["periodo"] }) {
  const conRetraso = fuentes.filter((f) => f.estado !== "al_dia");
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-tenue">
        Datos del {periodo.from} al {periodo.to}, y frescura de cada fuente:
      </p>
      <ul className="flex flex-wrap gap-2">
        {fuentes.map((f) => (
          <li key={f.nombre} className="rounded-md bg-hover px-2 py-1 text-sm">
            {ETIQUETA_FUENTE[f.nombre] ?? f.nombre}: {ETIQUETA_ESTADO[f.estado] ?? f.estado}
            {f.ultimoDia ? <span className="text-tenue"> · último día {f.ultimoDia}</span> : null}
          </li>
        ))}
      </ul>
      {conRetraso.length > 0 ? (
        <InlineNotice nivel="aviso" title="Hay fuentes que no están al día">
          <p>El asesor trabajará con lo último leído y lo dirá en su respuesta. No se presenta un dato viejo como actual.</p>
        </InlineNotice>
      ) : null}
    </div>
  );
}

/**
 * Lee la respuesta en vivo línea a línea (NDJSON). Los trozos son para mirar: lo que se guarda es la respuesta final,
 * ya saneada en el servidor, y solo si el stream termina bien.
 */
async function leerStream(respuesta: Response, alTrozo: (texto: string) => void, alFin: (threadId: string) => void): Promise<void> {
  const lector = respuesta.body?.getReader();
  if (!lector) throw new Error("sin_cuerpo");
  const decodificador = new TextDecoder();
  let pendiente = "";
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    pendiente += decodificador.decode(value, { stream: true });
    const lineas = pendiente.split("\n");
    pendiente = lineas.pop() ?? "";
    for (const linea of lineas) {
      if (linea.trim() === "") continue;
      const trozo = JSON.parse(linea) as { t: "delta" | "fin" | "error"; texto?: string; threadId?: string; mensaje?: string };
      if (trozo.t === "delta" && typeof trozo.texto === "string") alTrozo(trozo.texto);
      else if (trozo.t === "fin" && trozo.threadId) alFin(trozo.threadId);
      else if (trozo.t === "error") throw new Error(trozo.mensaje ?? "El asesor no ha podido responder.");
    }
  }
}

/** Formulario de pregunta, compartido por el chat y la pregunta de continuación. */
function Preguntar({
  siteId,
  threadId,
  deshabilitado,
  enVivo,
  alPreguntar,
}: {
  siteId: string;
  threadId: string | null;
  deshabilitado: boolean;
  enVivo: boolean;
  alPreguntar: (threadId: string) => void;
}) {
  const [pregunta, setPregunta] = useState("");
  const cliente = useQueryClient();
  const control = useRef<AbortController | null>(null);
  const [parcial, setParcial] = useState<string | null>(null);
  const [generando, setGenerando] = useState(false);
  const { mutacion, error } = useEscrituraSeo(
    siteId,
    (valores: { siteId: string; threadId?: string; pregunta: string }) => preguntarAsesor({ data: valores }),
    "El asesor ha respondido.",
    "No hemos podido obtener respuesta del asesor. Inténtalo de nuevo.",
    (r) => {
      setPregunta("");
      alPreguntar(r.threadId);
    },
  );
  const errorPregunta = error.campos.pregunta?.[0] ?? (Object.keys(error.campos).length === 0 ? error.general : undefined);
  const ocupado = generando || mutacion.isPending;

  const preguntarEnVivo = async () => {
    const mando = new AbortController();
    control.current = mando;
    setParcial("");
    setGenerando(true);
    try {
      const respuesta = await fetch("/api/asesor/stream", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ siteId, threadId: threadId ?? undefined, pregunta }),
        signal: mando.signal,
      });
      if (!respuesta.ok) {
        const cuerpo = (await respuesta.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(cuerpo?.error?.message ?? "El asesor no ha podido responder.");
      }
      await leerStream(
        respuesta,
        (texto) => setParcial((actual) => `${actual ?? ""}${texto}`),
        (hilo) => {
          setPregunta("");
          void cliente.invalidateQueries({ queryKey: ["asesor", siteId] });
          alPreguntar(hilo);
        },
      );
    } catch (fallo) {
      if (fallo instanceof Error && fallo.name === "AbortError") {
        toast.message("Respuesta cancelada. No se ha guardado nada.");
      } else {
        toast.error(fallo instanceof Error ? fallo.message : "El asesor no ha podido responder.");
      }
    } finally {
      control.current = null;
      setGenerando(false);
      setParcial(null);
    }
  };

  return (
    <form
      noValidate
      aria-label="Preguntar al asesor"
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (enVivo) {
          if (pregunta.trim().length >= 3) void preguntarEnVivo();
          return;
        }
        mutacion.mutate({ siteId, threadId: threadId ?? undefined, pregunta });
      }}
    >
      <label htmlFor="pregunta-asesor" className="font-medium">
        {threadId ? "Sigue la conversación" : "Tu pregunta"}
      </label>
      <textarea
        id="pregunta-asesor"
        name="pregunta"
        className="min-h-24 w-full rounded-md border border-linea bg-panel px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foco disabled:cursor-not-allowed disabled:opacity-60"
        value={pregunta}
        maxLength={AI_ADVISOR_CONTENT_MAX}
        disabled={deshabilitado || ocupado}
        aria-invalid={errorPregunta ? true : undefined}
        aria-describedby={errorPregunta ? "error-pregunta-asesor" : undefined}
        placeholder="Por ejemplo: ¿qué tres páginas debería mejorar primero y por qué?"
        onChange={(e) => setPregunta(e.target.value)}
      />
      {errorPregunta ? (
        <p id="error-pregunta-asesor" role="alert" className="text-sm text-error">
          {errorPregunta}
        </p>
      ) : null}
      {parcial !== null ? (
        <div aria-live="polite" aria-busy="true" className="tarjeta flex flex-col gap-1 p-3">
          <p className="text-xs text-tenue">Asesor · escribiendo…</p>
          {parcial === "" ? <p className="text-sm text-tenue">Pensando…</p> : <MarkdownAsesor texto={parcial} />}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={deshabilitado || ocupado || pregunta.trim().length < 3}>
          {ocupado ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
          {ocupado ? (enVivo ? "Respondiendo" : "Pensando") : "Preguntar"}
        </Button>
        {generando ? (
          <Button type="button" variant="secondary" onClick={() => control.current?.abort()}>
            <Square className="size-4" aria-hidden />
            Cancelar
          </Button>
        ) : null}
        <p className="text-sm text-tenue">
          {enVivo ? "La respuesta se escribe según llega y se guarda al terminar. " : ""}
          Cada pregunta gasta una llamada de tu cota diaria; el tope mayor del espacio lo comparten todas las personas.
        </p>
      </div>
    </form>
  );
}

/** Asesor SEO con IA: conversaciones guardadas y plan a demanda, sobre los datos ya leídos. */
export function Asesor({ siteId, datos, hiloAbierto }: { siteId: string; datos: AsesorUi; hiloAbierto: (id: string | undefined) => void }) {
  const sinPermiso = !datos.puedeGestionar;
  const apagado = !datos.estado.chat && !datos.estado.plan;
  const { mutacion: borrar, error: errorBorrar } = useEscrituraSeo(
    siteId,
    (valores: { siteId: string; threadId: string }) => borrarHiloAsesor({ data: valores }),
    "Conversación borrada.",
    "No hemos podido borrar la conversación.",
    () => hiloAbierto(undefined),
  );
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
            {plan.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Generar plan SEO
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={sinPermiso || !datos.hilo || datos.hilo.superficie !== "chat" || datos.hilo.mensajes.length === 0 || congelar.isPending}
            onClick={() => datos.hilo && congelar.mutate({ siteId, threadId: datos.hilo.id })}
          >
            {congelar.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Guardar este chat como plan
          </Button>
        </div>
      </div>

      {datos.planes.length > 0 ? (
        <section aria-label="Planes guardados" className="flex flex-col gap-2">
          <p className="font-medium">Planes guardados</p>
          <ul className="flex flex-col gap-2">
            {datos.planes.map((p) => (
              <li key={p.id} className="rounded-md border border-linea">
                <details>
                  <summary className="cursor-pointer px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foco">
                    <span className="text-sm leading-snug line-clamp-2">{p.extracto}</span>
                    <span className="block text-xs text-tenue">{formatearFechaHora(p.fecha)}</span>
                  </summary>
                  <div className="flex flex-col gap-2 px-3 pb-3">
                    <MarkdownAsesor texto={p.contenido} />
                    <div className="flex flex-wrap gap-2">
                      <Link
                        to="/webs/$webId/asesor/planes/$planId"
                        params={{ webId: siteId, planId: p.id }}
                        className={buttonVariants({ variant: "secondary", size: "sm" })}
                      >
                        <ExternalLink className="size-4" aria-hidden />
                        Abrir el plan
                      </Link>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          void globalThis.navigator.clipboard
                            .writeText(p.contenido)
                            .then(() => toast.success("Plan copiado al portapapeles."))
                            .catch(() => toast.error("No se ha podido copiar. Selecciona el texto y cópialo a mano."));
                        }}
                      >
                        <ClipboardCopy className="size-4" aria-hidden />
                        Copiar
                      </Button>
                      <Button type="button" variant="secondary" size="sm" disabled={sinPermiso || !datos.estado.chat || seguir.isPending} onClick={() => seguir.mutate({ siteId, planId: p.id })}>
                        <MessageSquarePlus className="size-4" aria-hidden />
                        Seguir en el chat
                      </Button>
                    </div>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {apagado ? (
        <InlineNotice nivel="aviso" title="El asesor no puede responder ahora">
          <p>{MENSAJE_MOTIVO[datos.estado.motivo ?? "credenciales"]}</p>
          <p>El historial y los planes guardados siguen disponibles para consulta.</p>
        </InlineNotice>
      ) : null}
      {datos.fuentes.length > 0 ? <Frescura fuentes={datos.fuentes} periodo={datos.periodo} /> : null}

          <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
            <nav aria-label="Conversaciones del asesor" className="flex flex-col gap-2">
              <p className="font-medium">Conversaciones</p>
              {datos.hilos.length === 0 ? (
                <p className="text-sm text-tenue">Todavía no hay ninguna. Haz la primera pregunta.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {datos.hilos.map((h) => (
                    <li key={h.id} className="flex min-w-0 items-center gap-1">
                      <Link
                        to="/webs/$webId/asesor"
                        params={{ webId: siteId }}
                        search={{ hilo: h.id }}
                        className="min-h-11 min-w-0 flex-1 cursor-pointer rounded-md px-3 py-2 text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foco aria-[current=page]:bg-hover"
                        activeOptions={{ exact: true }}
                      >
                        <span className="block truncate text-sm">{h.titulo}</span>
                        <span className="block text-xs text-tenue">
                          {h.superficie === "plan" ? "Plan" : "Chat"} · {h.mensajes} mensajes
                        </span>
                      </Link>
                      <Confirmar
                        etiqueta=""
                        ariaLabel={`Borrar la conversación ${h.titulo}`}
                        icono={<Trash2 className="size-4" aria-hidden />}
                        titulo="Borrar esta conversación"
                        descripcion="Se borran la pregunta, las respuestas y los planes guardados de esta conversación. No se puede deshacer."
                        accion="Borrar"
                        pendiente={sinPermiso || borrar.isPending}
                        onConfirmar={() => borrar.mutate({ siteId, threadId: h.id })}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {errorBorrar.general || errorBorrar.campos.threadId ? (
                <p role="alert" className="text-sm text-error">
                  {errorBorrar.general ?? errorBorrar.campos.threadId?.[0]}
                </p>
              ) : null}
            </nav>

            <section aria-label="Conversación" className="flex min-w-0 flex-col gap-4">
              {datos.hilo && datos.hilo.mensajes.length > 0 ? (
                <ol className="flex flex-col gap-3">
                  {datos.hilo.mensajes.map((m) => (
                    <li key={m.id} className={m.rol === "user" ? "rounded-md bg-hover p-3" : "rounded-md border border-linea p-3"}>
                      <p className="text-xs text-tenue">{m.rol === "user" ? "Tú" : "Asesor"} · {formatearFechaHora(m.fecha)}</p>
                      {m.rol === "user" ? <p className="break-words">{m.texto}</p> : <MarkdownAsesor texto={m.texto} />}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-tenue">El asesor responde con los datos de esta web: Search Console, posiciones, problemas, Core Web Vitals y conversiones.</p>
              )}
              {datos.estado.chat ? (
                <Preguntar
                  siteId={siteId}
                  threadId={datos.hilo?.id ?? null}
                  deshabilitado={sinPermiso}
                  enVivo={datos.estado.chatStream}
                  alPreguntar={hiloAbierto}
                />
              ) : (
                <InlineNotice nivel="info">El chat está apagado en este espacio. El plan a demanda sigue disponible si está encendido.</InlineNotice>
              )}
            </section>
          </div>
    </div>
  );
}
