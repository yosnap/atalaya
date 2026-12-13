import { useState } from "react";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useCoste } from "@/lib/use-coste";
import { estimateAuditUsd } from "@/server/seo/prices";
import { guardarAjustesAuditoria, type AuditoriaSeoUi } from "@/server/ui/seo-functions";
import { formatearEntero } from "./formato";
import { useEscrituraSeo } from "./use-escritura-seo";

const MODOS = [
  { value: "demanda", label: "A demanda: solo cuando la pidas" },
  { value: "mensual", label: "Mensual: una al mes, automática" },
];

interface Ajustes {
  auditMode: "demanda" | "mensual";
  paginas: string;
  auditJavascript: boolean;
}

export function FormularioAjustes({ siteId, datos }: { siteId: string; datos: AuditoriaSeoUi }) {
  const [v, setV] = useState<Ajustes>({ auditMode: datos.ajustes.auditMode, paginas: String(datos.ajustes.auditMaxPages), auditJavascript: datos.ajustes.auditJavascript });
  const { mutacion, error } = useEscrituraSeo<unknown, unknown>(siteId, (valores) => guardarAjustesAuditoria({ data: valores }), "Ajustes de la auditoría guardados.", "No hemos podido guardar los ajustes. Inténtalo de nuevo.");
  const coste = useCoste();
  const paginasNum = Number(v.paginas);
  const estimado = Number.isFinite(paginasNum) && paginasNum >= 1 ? estimateAuditUsd(Math.min(Math.floor(paginasNum), datos.maximoPaginas), v.auditJavascript) : 0;
  const deshabilitado = !datos.puedeGestionar || !datos.moduloActivo;
  return (
    <form noValidate aria-label="Ajustes de la auditoría" className="flex max-w-xl flex-col gap-4" onSubmit={(e) => { e.preventDefault(); mutacion.mutate({ siteId, auditMode: v.auditMode, auditMaxPages: v.paginas.trim() === "" ? Number.NaN : Number(v.paginas), auditJavascript: v.auditJavascript }); }}>
      {error.general ? <InlineNotice nivel="error" title="No se han guardado los ajustes">{error.general}</InlineNotice> : null}
      <FormField id="auditoria-modo" label="Cuándo se audita" errors={error.campos.auditMode}>
        {(a) => <Select {...a} value={v.auditMode} onValueChange={(m) => setV({ ...v, auditMode: m === "mensual" ? "mensual" : "demanda" })} options={MODOS} disabled={deshabilitado} />}
      </FormField>
      <FormField id="auditoria-paginas" label="Máximo de páginas" hint={`De 1 a ${formatearEntero(datos.maximoPaginas)}. Cuantas más páginas, más cuesta cada auditoría.`} errors={error.campos.auditMaxPages}>
        {(a) => <Input {...a} name="paginas" type="number" inputMode="numeric" min={1} max={datos.maximoPaginas} value={v.paginas} onChange={(e) => setV({ ...v, paginas: e.target.value })} disabled={deshabilitado} />}
      </FormField>
      <div className="flex items-start gap-3">
        <Checkbox id="auditoria-js" checked={v.auditJavascript} onCheckedChange={(c) => setV({ ...v, auditJavascript: c === true })} disabled={deshabilitado} />
        <label htmlFor="auditoria-js" className="cursor-pointer">
          <span className="font-medium">Cargar JavaScript al rastrear</span>
          <span className="block text-tenue">Necesario para webs que pintan el contenido en el navegador. Es más lento y cuesta más.</span>
        </label>
      </div>
      <p className="text-tenue" aria-live="polite">
        Coste estimado de cada rastreo: <strong className="font-semibold">{coste(estimado).texto}</strong>. Cuenta contra el presupuesto SEO del mes y, si no cabe, no se lanza.
      </p>
      <div>
        <Button type="submit" disabled={deshabilitado || mutacion.isPending}>{mutacion.isPending ? "Guardando…" : "Guardar ajustes"}</Button>
      </div>
    </form>
  );
}
