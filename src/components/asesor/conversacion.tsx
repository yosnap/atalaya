import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { ClipboardCopy, Loader2, Send, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { InlineNotice } from "@/components/inline-notice";
import { useEscrituraSeo } from "@/components/seo/use-escritura-seo";
import { formatearFechaHora } from "@/lib/format";
import { preguntarAsesor } from "@/server/ui/asesor-functions";
import { AI_ADVISOR_CONTENT_MAX } from "@/shared/ai-advisor";
import type { AsesorUi } from "@/shared/asesor-ui";
import { MarkdownAsesor } from "@/components/asesor/markdown";
import { leerStream } from "@/components/asesor/leer-stream";

const motionReducido = (): boolean => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/**
 * Comportamiento de scroll del chat (tramo 4 de la fase 9), definido así:
 *
 * - Al enviar una pregunta y al terminar la respuesta, la vista se lleva al final de la conversación.
 * - Mientras el modelo escribe, la vista sigue el final **solo si el usuario sigue ahí**: si ha subido el
 *   scroll, no se le arrastra. «Seguir» se recalcula en cada scroll real del usuario.
 * - El desplazamiento respeta `prefers-reduced-motion`: con movimiento reducido el salto es instantáneo.
 */
export function Conversacion({
  siteId,
  hilo,
  chatActivo,
  enVivo,
  sinPermiso,
  hiloAbierto,
}: {
  siteId: string;
  hilo: AsesorUi["hilo"];
  chatActivo: boolean;
  enVivo: boolean;
  sinPermiso: boolean;
  hiloAbierto: (id: string | undefined) => void;
}) {
  const finalRef = useRef<HTMLDivElement | null>(null);
  const siguiendoRef = useRef(true);
  const quitarSeguimiento = useRef<(() => void) | null>(null);

  /** El listener de scroll se ancla con el nodo final (callback ref) y se retira al desmontar: sin `useEffect`. */
  const anclarFinal = useCallback((nodo: HTMLDivElement | null) => {
    quitarSeguimiento.current?.();
    quitarSeguimiento.current = null;
    finalRef.current = nodo;
    if (!nodo) return;
    const alScroll = () => {
      const doc = document.documentElement;
      siguiendoRef.current = doc.scrollHeight - globalThis.scrollY - globalThis.innerHeight < 240;
    };
    globalThis.addEventListener("scroll", alScroll, { passive: true });
    quitarSeguimiento.current = () => globalThis.removeEventListener("scroll", alScroll);
  }, []);

  const irAlFinal = (inmediato = false) => {
    finalRef.current?.scrollIntoView({ behavior: inmediato || motionReducido() ? "auto" : "smooth", block: "end" });
  };
  /** Solo si el usuario sigue siguiendo: se usa mientras llega el parcial, con salto instantáneo para no pelear con el scroll. */
  const irAlFinalSiSigue = () => {
    if (siguiendoRef.current) irAlFinal(true);
  };
  /** En el próximo pintado (cuando los datos ya se han refrescado), lleva la vista al final con transición. */
  const programarIrAlFinal = () => {
    globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(() => irAlFinal()));
  };

  const copiarRespuesta = async (texto: string) => {
    try {
      await globalThis.navigator.clipboard.writeText(texto);
      toast.success("Respuesta copiada en Markdown.");
    } catch {
      toast.error("El navegador no ha dejado copiar. Selecciona el texto y cópialo a mano.");
    }
  };

  return (
    <section aria-label="Conversación" className="flex min-w-0 flex-col gap-4">
      {hilo && hilo.mensajes.length > 0 ? (
        <ol className="flex flex-col gap-3">
          {hilo.mensajes.map((m) => (
            <li key={m.id} className={m.rol === "user" ? "rounded-md bg-hover p-3" : "rounded-md border border-linea p-3"}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-tenue">
                  {m.rol === "user" ? "Tú" : "Asesor"} · {formatearFechaHora(m.fecha)}
                </p>
                {m.rol === "assistant" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label="Copiar la respuesta en Markdown"
                    className="-my-1.5"
                    onClick={() => void copiarRespuesta(m.texto)}
                  >
                    <ClipboardCopy className="size-4" aria-hidden />
                    Copiar
                  </Button>
                ) : null}
              </div>
              {m.rol === "user" ? <p className="break-words">{m.texto}</p> : <MarkdownAsesor texto={m.texto} />}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-tenue">El asesor responde con los datos de esta web: Search Console, posiciones, problemas, Core Web Vitals y conversiones.</p>
      )}
      {chatActivo ? (
        <Preguntar
          siteId={siteId}
          threadId={hilo?.id ?? null}
          deshabilitado={sinPermiso}
          enVivo={enVivo}
          alPreguntar={hiloAbierto}
          alCrecer={irAlFinalSiSigue}
          alTerminar={programarIrAlFinal}
        />
      ) : (
        <InlineNotice nivel="info">El chat está apagado en este espacio. El plan a demanda sigue disponible si está encendido.</InlineNotice>
      )}
      <div ref={anclarFinal} aria-hidden="true" />
    </section>
  );
}

/** Formulario de pregunta: mutación normal o respuesta en vivo según el proveedor (`chatStream`). */
function Preguntar({
  siteId,
  threadId,
  deshabilitado,
  enVivo,
  alPreguntar,
  alCrecer,
  alTerminar,
}: {
  siteId: string;
  threadId: string | null;
  deshabilitado: boolean;
  enVivo: boolean;
  alPreguntar: (threadId: string) => void;
  alCrecer: () => void;
  alTerminar: () => void;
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
      alTerminar();
    },
  );
  const errorPregunta = error.campos.pregunta?.[0] ?? (Object.keys(error.campos).length === 0 ? error.general : undefined);
  const ocupado = generando || mutacion.isPending;

  const preguntarEnVivo = async () => {
    const mando = new AbortController();
    control.current = mando;
    setParcial("");
    setGenerando(true);
    alTerminar();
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
        (texto) => {
          setParcial((actual) => `${actual ?? ""}${texto}`);
          alCrecer();
        },
        (hilo) => {
          setPregunta("");
          alPreguntar(hilo);
          void cliente.invalidateQueries({ queryKey: ["seo", siteId, "asesor"] }).finally(alTerminar);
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
          {parcial === "" ? (
            <p className="text-sm text-tenue">Pensando…</p>
          ) : (
            <p className="flex items-end gap-1">
              <span className="min-w-0 flex-1">
                <MarkdownAsesor texto={parcial} />
              </span>
              {/* Cursor de tipeo; el CSS global ya recorta las animaciones con prefers-reduced-motion y motion-safe lo refuerza. */}
              <span aria-hidden="true" className="mb-1 inline-block h-4 w-0.5 shrink-0 bg-texto motion-safe:animate-pulse" />
            </p>
          )}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={deshabilitado || ocupado || pregunta.trim().length < 3}>
          {ocupado ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Send className="size-4" aria-hidden />}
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