import { Pencil } from "lucide-react";
import { useState } from "react";
import { SIN_ERROR } from "@/components/alertas/use-escritura";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cambiarPreguntaIa } from "@/server/ui/visibilidad-ia-functions";
import { SEO_LLM_QUESTION_MAX_LENGTH } from "@/shared/seo";
import { useEscrituraSeo } from "./use-escritura-seo";

const CAMPO = "min-h-11 w-full rounded-md border border-campo bg-panel px-3.5 py-2.5 text-texto placeholder:text-tenue disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-2 aria-[invalid=true]:border-error";

interface PreguntaEditable {
  id: string;
  question: string;
  confirmada: boolean;
}

/**
 * Cambia el texto de una pregunta. Una pregunta que ya estaba confirmada sigue confirmada: quien la reescribe a mano
 * ya ha decidido que se pregunte (igual que al añadirla); una sin confirmar sigue por confirmar. Las respuestas
 * anteriores se conservan y quedan marcadas como de la redacción anterior.
 */
export function EditarPreguntaIa({ siteId, pregunta, deshabilitado }: { siteId: string; pregunta: PreguntaEditable; deshabilitado: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState(pregunta.question);
  const { mutacion, error, setError } = useEscrituraSeo<string, { ok: true }>(
    siteId,
    (question) => cambiarPreguntaIa({ data: { siteId, questionId: pregunta.id, question, ...(pregunta.confirmada ? { confirmar: true } : {}) } }),
    "Pregunta actualizada. Las respuestas anteriores quedan marcadas como de la redacción anterior.",
    "No hemos podido guardar la pregunta. Inténtalo de nuevo.",
    () => setAbierto(false),
  );
  const sinCambios = texto.replace(/\s+/g, " ").trim() === pregunta.question;
  const alCambiarApertura = (valor: boolean) => {
    if (valor) {
      setTexto(pregunta.question);
      setError(SIN_ERROR);
    }
    setAbierto(valor);
  };
  return (
    <Dialog open={abierto} onOpenChange={alCambiarApertura}>
      <DialogTrigger render={<Button variant="secondary" size="sm" aria-label={`Editar: ${pregunta.question}`} disabled={deshabilitado} />}>
        <Pencil aria-hidden className="size-4" />
        Editar
      </DialogTrigger>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (texto.trim() !== "" && !sinCambios) mutacion.mutate(texto);
          }}
        >
          <DialogTitle>Editar pregunta</DialogTitle>
          <DialogDescription>Las respuestas ya recibidas no se borran: se marcarán como de la redacción anterior y no cuentan en la visibilidad actual.</DialogDescription>
          {error.general && Object.keys(error.campos).length === 0 ? <InlineNotice nivel="error" title="No se ha guardado">{error.general}</InlineNotice> : null}
          <FormField id={`editar-pregunta-${pregunta.id}`} label="Pregunta para los modelos" errors={error.campos.question ?? []}>
            {(a) => <input {...a} type="text" name="pregunta" autoComplete="off" className={CAMPO} value={texto} maxLength={SEO_LLM_QUESTION_MAX_LENGTH} onChange={(e) => setTexto(e.target.value)} />}
          </FormField>
          <DialogFooter>
            <Button type="button" variant="secondary" className="min-h-11" onClick={() => setAbierto(false)}>Cancelar</Button>
            <Button type="submit" className="min-h-11" disabled={mutacion.isPending || texto.trim() === "" || sinCambios}>Guardar pregunta</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
