import { Bot, Play, Plus, Sparkles } from "lucide-react";
import { useState } from "react";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Segmentado } from "@/components/ui/segmentado";
import { anadirPreguntaIa, cambiarPreguntaIa, guardarModelosIa, lanzarVisibilidadIa, sembrarPreguntasIa, type VisibilidadIaUi } from "@/server/ui/visibilidad-ia-functions";
import type { SeoLlmProvider } from "@/shared/seo";
import type { VISTAS_VISIBILIDAD_IA } from "@/shared/seo-ui";
import { EstadoVacio } from "./dato";
import { EditarPreguntaIa } from "./editar-pregunta-ia";
import { formatearEntero } from "./formato";
import { useEscrituraSeo } from "./use-escritura-seo";

type Vista = (typeof VISTAS_VISIBILIDAD_IA)[number];

const MODELOS: Record<SeoLlmProvider, string> = { chat_gpt: "ChatGPT", claude: "Claude", gemini: "Gemini", perplexity: "Perplexity" };
const ESTADOS: Record<string, string> = { pendiente: "Pendiente", enviada: "En curso", terminada: "Respondida", fallida: "Fallida", cancelada: "Cancelada" };
const CAMPO = "min-h-11 w-full rounded-md border border-campo bg-panel px-3.5 py-2.5 text-texto placeholder:text-tenue disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-2 aria-[invalid=true]:border-error";
const nombreModelo = (p: string): string => MODELOS[p as SeoLlmProvider] ?? p;

function Cifra({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="rounded-md border border-linea bg-panel p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-tenue">{rotulo}</p>
      <p className="mt-1 text-2xl font-semibold text-texto">{valor}</p>
    </div>
  );
}

function Lanzar({ siteId, deshabilitado }: { siteId: string; deshabilitado: boolean }) {
  const { mutacion, error } = useEscrituraSeo<void, { estado: "en_cola" | "ya_en_cola" }>(
    siteId,
    () => lanzarVisibilidadIa({ data: { siteId } }),
    (r) => (r.estado === "ya_en_cola" ? "Ya hay una ronda en cola o en marcha. Recarga en unos minutos para ver las respuestas." : "Ronda en cola: se preguntará a los modelos en unos minutos. Recarga después para ver las respuestas."),
    "No hemos podido preguntar a los modelos. Inténtalo de nuevo.",
  );
  return (
    <div className="flex flex-col gap-2">
      {error.general ? <InlineNotice nivel="error" title="No se ha lanzado">{error.general}</InlineNotice> : null}
      <div>
        <Button type="button" className="min-h-11" disabled={deshabilitado || mutacion.isPending} onClick={() => mutacion.mutate()}>
          <Play aria-hidden className="size-4" />
          Preguntar ahora
        </Button>
      </div>
    </div>
  );
}

function TablaVisibilidad({ datos, onSemana }: { datos: VisibilidadIaUi; onSemana: (s: string) => void }) {
  const r = datos.resumen;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Cifra rotulo="Respuestas" valor={formatearEntero(r.respondidas)} />
        <Cifra rotulo="Te mencionan" valor={r.respondidas === 0 ? "Sin dato" : `${formatearEntero(r.conMencion)} de ${formatearEntero(r.respondidas)}`} />
        <Cifra rotulo="Te citan como fuente" valor={r.respondidas === 0 ? "Sin dato" : formatearEntero(r.citadas)} />
        <Cifra rotulo="Pendientes" valor={formatearEntero(r.pendientes)} />
      </div>
      {datos.semanas.length > 1 ? (
        <Segmentado etiqueta="Semana" value={datos.semana} onValueChange={onSemana} opciones={datos.semanas.slice(0, 6).map((s) => ({ value: s, etiqueta: s }))} />
      ) : null}
      {datos.resultados.length === 0 ? (
        <EstadoVacio titulo="Aún no hay respuestas">Confirma preguntas, elige los modelos y enciende la función en Configuración, pestaña Consumo. La ronda semanal se hace el lunes.</EstadoVacio>
      ) : (
        <table className="tabla-densa w-full">
          <caption className="sr-only">Visibilidad de la web en las respuestas de cada modelo, semana del {datos.semana}</caption>
          <thead>
            <tr>
              <th scope="col" className="text-left">Pregunta</th>
              <th scope="col" className="text-left">Modelo</th>
              <th scope="col" className="text-left">Estado</th>
              <th scope="col" className="text-left">Mención</th>
              <th scope="col" className="text-right">Posición como fuente</th>
            </tr>
          </thead>
          <tbody>
            {datos.resultados.map((f) => (
              <tr key={`${f.questionId}-${f.provider}`}>
                <th scope="row" className="text-left font-medium">
                  {f.question}
                  {f.textoCambiado ? <span className="mt-0.5 block text-xs font-normal text-tenue">Respuesta a una redacción anterior de la pregunta: no cuenta en las cifras de arriba.</span> : null}
                </th>
                <td>{nombreModelo(f.provider)}</td>
                <td>{ESTADOS[f.status] ?? f.status}</td>
                <td>{f.status !== "terminada" ? "—" : f.cited ? "Citada como fuente" : f.mentioned ? "Mencionada" : "No aparece"}</td>
                <td className="text-right">{f.position === null ? "—" : formatearEntero(f.position)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Preguntas({ siteId, datos, deshabilitado }: { siteId: string; datos: VisibilidadIaUi; deshabilitado: boolean }) {
  const [texto, setTexto] = useState("");
  const alta = useEscrituraSeo<string, { estado: string }>(siteId, (question) => anadirPreguntaIa({ data: { siteId, question } }), (r) => (r.estado === "duplicada" ? "Esa pregunta ya estaba en la lista." : "Pregunta añadida y confirmada."), "No hemos podido añadir la pregunta. Inténtalo de nuevo.", () => setTexto(""));
  const siembra = useEscrituraSeo<void, { creadas: number }>(siteId, () => sembrarPreguntasIa({ data: { siteId } }), (r) => (r.creadas === 0 ? "No hay palabras nuevas de las que proponer preguntas." : `${r.creadas} preguntas propuestas: confírmalas para que se consulten.`), "No hemos podido proponer preguntas. Inténtalo de nuevo.");
  const cambio = useEscrituraSeo<{ questionId: string; active?: boolean; confirmar?: boolean }, { ok: true }>(siteId, (v) => cambiarPreguntaIa({ data: { siteId, ...v } }), "Pregunta actualizada.", "No hemos podido cambiar la pregunta. Inténtalo de nuevo.");
  const activas = datos.preguntas.filter((p) => p.active).length;
  return (
    <div className="flex flex-col gap-4">
      <form
        noValidate
        aria-label="Añadir pregunta"
        className="flex max-w-xl flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (texto.trim() !== "") alta.mutacion.mutate(texto);
        }}
      >
        {alta.error.general ? <InlineNotice nivel="error" title="No se ha añadido">{alta.error.general}</InlineNotice> : null}
        <FormField id="pregunta-ia" label="Pregunta para los modelos" hint={`Escríbela como la haría un cliente. Te quedan ${Math.max(0, datos.maximoPreguntas - activas)}.`} errors={alta.error.campos.question ?? []}>
          {(a) => <input {...a} type="text" name="pregunta" autoComplete="off" className={CAMPO} value={texto} maxLength={500} onChange={(e) => setTexto(e.target.value)} disabled={deshabilitado || activas >= datos.maximoPreguntas} />}
        </FormField>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="min-h-11" disabled={deshabilitado || activas >= datos.maximoPreguntas || alta.mutacion.isPending}>
            <Plus aria-hidden className="size-4" />
            Añadir pregunta
          </Button>
          <Button type="button" variant="secondary" className="min-h-11" disabled={deshabilitado || siembra.mutacion.isPending} onClick={() => siembra.mutacion.mutate()}>
            <Sparkles aria-hidden className="size-4" />
            Proponer desde mis palabras
          </Button>
        </div>
      </form>
      {datos.preguntas.length === 0 ? (
        <EstadoVacio titulo="Aún no hay preguntas">Añade hasta {datos.maximoPreguntas}. Solo se consultan las confirmadas y activas.</EstadoVacio>
      ) : (
        <table className="tabla-densa w-full">
          <caption className="sr-only">Preguntas para los modelos de IA</caption>
          <thead>
            <tr>
              <th scope="col" className="text-left">Pregunta</th>
              <th scope="col" className="text-left">Estado</th>
              <th scope="col" className="text-right">Acción</th>
            </tr>
          </thead>
          <tbody>
            {datos.preguntas.map((p) => (
              <tr key={p.id}>
                <th scope="row" className="text-left font-medium">{p.question}</th>
                <td>{!p.active ? "Desactivada" : p.confirmada ? "Confirmada" : "Por confirmar"}</td>
                <td className="text-right">
                  <div className="flex justify-end gap-2">
                    {p.active && !p.confirmada ? (
                      <Button variant="secondary" size="sm" aria-label={`Confirmar: ${p.question}`} disabled={deshabilitado || cambio.mutacion.isPending} onClick={() => cambio.mutacion.mutate({ questionId: p.id, confirmar: true })}>
                        Confirmar
                      </Button>
                    ) : null}
                    <EditarPreguntaIa siteId={siteId} pregunta={p} deshabilitado={deshabilitado || cambio.mutacion.isPending} />
                    <Button variant="secondary" size="sm" aria-label={`${p.active ? "Desactivar" : "Reactivar"}: ${p.question}`} disabled={deshabilitado || cambio.mutacion.isPending} onClick={() => cambio.mutacion.mutate({ questionId: p.id, active: !p.active })}>
                      {p.active ? "Desactivar" : "Reactivar"}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Modelos({ siteId, datos, deshabilitado }: { siteId: string; datos: VisibilidadIaUi; deshabilitado: boolean }) {
  const [elegidos, setElegidos] = useState<string[]>(datos.modelos);
  const { mutacion, error } = useEscrituraSeo<string[], { modelos: string[] }>(siteId, (modelos) => guardarModelosIa({ data: { siteId, modelos: modelos as SeoLlmProvider[] } }), "Modelos guardados.", "No hemos podido guardar los modelos. Inténtalo de nuevo.");
  const alternar = (m: string) => setElegidos((e) => (e.includes(m) ? e.filter((x) => x !== m) : [...e, m]));
  return (
    <form
      aria-label="Modelos a consultar"
      className="flex max-w-xl flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        mutacion.mutate(elegidos);
      }}
    >
      {error.general ? <InlineNotice nivel="error" title="No se han guardado">{error.general}</InlineNotice> : null}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-medium text-texto">Modelos (máximo {datos.maximoModelos})</legend>
        {datos.modelosDisponibles.map((m) => {
          const marcado = elegidos.includes(m);
          return (
            <label key={m} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-linea bg-panel px-3.5">
              <input type="checkbox" className="size-4 cursor-pointer" checked={marcado} disabled={deshabilitado || (!marcado && elegidos.length >= datos.maximoModelos)} onChange={() => alternar(m)} />
              {nombreModelo(m)}
            </label>
          );
        })}
      </fieldset>
      <div>
        <Button type="submit" className="min-h-11" disabled={deshabilitado || mutacion.isPending}>Guardar modelos</Button>
      </div>
    </form>
  );
}

/** Visibilidad de la web en respuestas de modelos de IA: resultados guardados, preguntas y modelos elegidos. */
export function VisibilidadIa({ siteId, datos, vista, onVista, onSemana }: { siteId: string; datos: VisibilidadIaUi; vista: Vista; onVista: (v: Vista) => void; onSemana: (s: string) => void }) {
  const deshabilitado = !datos.moduloActivo || !datos.puedeGestionar;
  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-2 text-tenue">
        <Bot aria-hidden className="size-4" />
        Cada lunes se pregunta a los modelos elegidos y se comprueba si tu web aparece en la respuesta.
      </p>
      {datos.funcionApagada ? (
        <InlineNotice nivel="aviso" title="La visibilidad en IA está apagada en esta web">
          <p>No se pregunta a ningún modelo ni se gasta nada. Enciéndela en Configuración, pestaña Consumo, cuando quieras usarla.</p>
        </InlineNotice>
      ) : null}
      {datos.cuentaDatos ? null : <InlineNotice nivel="info">Falta conectar la cuenta de datos SEO avanzados en Integraciones para poder preguntar a los modelos.</InlineNotice>}
      <Lanzar siteId={siteId} deshabilitado={deshabilitado || datos.funcionApagada || !datos.cuentaDatos} />
      <Segmentado
        etiqueta="Vista de visibilidad en IA"
        value={vista}
        onValueChange={onVista}
        opciones={[
          { value: "visibilidad", etiqueta: "Visibilidad" },
          { value: "preguntas", etiqueta: "Preguntas" },
          { value: "modelos", etiqueta: "Modelos" },
        ]}
      />
      {vista === "visibilidad" ? <TablaVisibilidad datos={datos} onSemana={onSemana} /> : vista === "preguntas" ? <Preguntas siteId={siteId} datos={datos} deshabilitado={deshabilitado} /> : <Modelos key={datos.modelos.join(",")} siteId={siteId} datos={datos} deshabilitado={deshabilitado} />}
    </div>
  );
}
