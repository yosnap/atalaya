import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { aErrorDeFormulario } from "@/components/conexiones/errores";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { unwrap } from "@/lib/app-error";
import { camposDeZod } from "@/lib/zod-fields";
import { crearInforme, editarInforme } from "@/server/ui/informes-functions";
import { DIAS_SEMANA, type InformeUi } from "@/shared/informes-ui";
import {
  DEFAULT_SEND_TIME,
  MONTH_DAY_MAX,
  REPORT_NAME_MAX,
  REPORT_PERIOD_LABELS,
  REPORT_PERIODS,
  REPORT_SECTION_LABELS,
  REPORT_SECTIONS,
  reportInputSchema,
  reportUpdateSchema,
  type ReportSchedule,
} from "@/shared/report-schema";

interface Valores {
  name: string;
  sections: string[];
  period: string;
  tipo: ReportSchedule["tipo"];
  diaSemana: string;
  diaMes: string;
  cadaDias: string;
  hora: string;
  desde: string;
  aiSummary: boolean;
  active: boolean;
}

const VACIO: Valores = { name: "", sections: ["analiticas"], period: "mes_anterior", tipo: "ninguna", diaSemana: "1", diaMes: "1", cadaDias: "14", hora: DEFAULT_SEND_TIME, desde: "", aiSummary: false, active: true };

function deInforme(i: InformeUi): Valores {
  const p = i.schedule;
  return {
    ...VACIO,
    name: i.name,
    sections: i.sections,
    period: i.period,
    tipo: p.tipo,
    ...(p.tipo === "semanal" ? { diaSemana: String(p.diaSemana), hora: p.hora } : {}),
    ...(p.tipo === "mensual" ? { diaMes: String(p.diaMes), hora: p.hora } : {}),
    ...(p.tipo === "personalizada" ? { cadaDias: String(p.cadaDias), hora: p.hora, desde: p.desde } : {}),
    aiSummary: i.aiSummary,
    active: i.active,
  };
}

function programacion(v: Valores): unknown {
  switch (v.tipo) {
    case "semanal":
      return { tipo: "semanal", diaSemana: Number(v.diaSemana), hora: v.hora };
    case "mensual":
      return { tipo: "mensual", diaMes: v.diaMes === "" ? Number.NaN : Number(v.diaMes), hora: v.hora };
    case "personalizada":
      return { tipo: "personalizada", cadaDias: v.cadaDias === "" ? Number.NaN : Number(v.cadaDias), hora: v.hora, desde: v.desde };
    default:
      return { tipo: "ninguna" };
  }
}

const OPCIONES_TIPO = [
  { value: "ninguna", label: "Sin envío programado" },
  { value: "semanal", label: "Cada semana" },
  { value: "mensual", label: "Cada mes" },
  { value: "personalizada", label: "Cada cierto número de días" },
];

interface Propiedades {
  siteId: string;
  /** Con informe, edita; sin él, crea. */
  informe?: InformeUi;
  soloLectura?: boolean;
}

/** Alta y edición de un informe: nombre, secciones, periodo, programación en hora de Madrid y resumen por IA. */
export function FormularioInforme({ siteId, informe, soloLectura = false }: Propiedades) {
  const [v, setV] = useState<Valores>(informe ? deInforme(informe) : VACIO);
  const [campos, setCampos] = useState<Record<string, string[]>>({});
  const [general, setGeneral] = useState<string | undefined>();
  const cliente = useQueryClient();
  const navegar = useNavigate();
  const cambiar = (parcial: Partial<Valores>) => setV((actual) => ({ ...actual, ...parcial }));

  const mutacion = useMutation({
    mutationFn: async (datos: unknown) => {
      if (informe) return unwrap(await editarInforme({ data: { siteId, reportId: informe.id, cambios: datos } }));
      return unwrap(await crearInforme({ data: { siteId, datos } }));
    },
    onMutate: () => {
      setCampos({});
      setGeneral(undefined);
    },
    onSuccess: async (resultado) => {
      toast.success(informe ? "Informe guardado." : "Informe creado.");
      await Promise.all([cliente.invalidateQueries({ queryKey: ["informes", siteId] }), cliente.invalidateQueries({ queryKey: ["informe", siteId] })]);
      if (!informe) await navegar({ to: "/webs/$webId/informes/$informeId", params: { webId: siteId, informeId: resultado.id }, search: { pestana: undefined } });
    },
    onError: (e) => {
      const error = aErrorDeFormulario(e, informe ? "No hemos podido guardar el informe. Inténtalo de nuevo." : "No hemos podido crear el informe. Inténtalo de nuevo.");
      setCampos(error?.campos ?? {});
      setGeneral(error?.general);
    },
  });

  const enviar = () => {
    const base = { name: v.name, sections: v.sections, period: v.period, schedule: programacion(v), aiSummary: v.aiSummary };
    const analisis = informe ? reportUpdateSchema.safeParse({ ...base, active: v.active }) : reportInputSchema.safeParse(base);
    if (!analisis.success) {
      setCampos(camposDeZod(analisis.error));
      setGeneral(undefined);
      return;
    }
    mutacion.mutate(analisis.data);
  };

  const deshabilitado = soloLectura || mutacion.isPending;
  const alternar = (seccion: string, marcada: boolean) => cambiar({ sections: marcada ? [...v.sections, seccion] : v.sections.filter((s) => s !== seccion) });
  const hasta = new Date();
  hasta.setFullYear(hasta.getFullYear() + 1);

  return (
    <form noValidate className="flex max-w-xl flex-col gap-5" aria-label={informe ? "Ajustes del informe" : "Nuevo informe"} onSubmit={(ev) => { ev.preventDefault(); enviar(); }}>
      {general ? <InlineNotice nivel="error" title="No se ha guardado el informe">{general}</InlineNotice> : null}
      <FormField id="informe-nombre" label="Nombre" hint="Es el que verá el cliente en el informe y en el correo." errors={campos.name}>
        {(a) => <Input {...a} name="nombre" autoComplete="off" maxLength={REPORT_NAME_MAX + 20} value={v.name} disabled={deshabilitado} onChange={(ev) => cambiar({ name: ev.target.value })} />}
      </FormField>

      <fieldset className="flex flex-col gap-1" aria-describedby={campos.sections ? "informe-secciones-error" : undefined} disabled={deshabilitado}>
        <legend className="font-medium">Secciones</legend>
        {REPORT_SECTIONS.map((s) => (
          <label key={s} className="flex min-h-11 cursor-pointer items-center gap-2.5 has-[[data-disabled]]:cursor-not-allowed">
            <Checkbox checked={v.sections.includes(s)} disabled={deshabilitado} onCheckedChange={(c) => alternar(s, c === true)} />
            {REPORT_SECTION_LABELS[s]}
          </label>
        ))}
        {campos.sections ? <p id="informe-secciones-error" role="alert" className="font-medium text-error">{campos.sections.join(" ")}</p> : null}
      </fieldset>

      <FormField id="informe-periodo" label="Periodo que recoge" errors={campos.period}>
        {(a) => <Select {...a} value={v.period} disabled={deshabilitado} onValueChange={(period) => cambiar({ period })} options={REPORT_PERIODS.map((p) => ({ value: p, label: REPORT_PERIOD_LABELS[p] }))} />}
      </FormField>

      <FormField id="informe-programacion" label="Envío programado" hint="Las horas son de Madrid. No se programa entre las 02:00 y las 02:59." errors={campos.schedule}>
        {(a) => <Select {...a} value={v.tipo} disabled={deshabilitado} onValueChange={(tipo) => cambiar({ tipo: tipo as Valores["tipo"] })} options={OPCIONES_TIPO} />}
      </FormField>
      {v.tipo === "semanal" ? (
        <FormField id="informe-dia-semana" label="Día de la semana">
          {(a) => <Select {...a} value={v.diaSemana} disabled={deshabilitado} onValueChange={(diaSemana) => cambiar({ diaSemana })} options={DIAS_SEMANA.map((d, i) => ({ value: String(i + 1), label: d }))} />}
        </FormField>
      ) : null}
      {v.tipo === "mensual" ? (
        <FormField id="informe-dia-mes" label="Día del mes" hint={`Del 1 al ${MONTH_DAY_MAX}, para que valga en todos los meses.`}>
          {(a) => <Input {...a} name="dia-mes" type="number" inputMode="numeric" min={1} max={MONTH_DAY_MAX} value={v.diaMes} disabled={deshabilitado} onChange={(ev) => cambiar({ diaMes: ev.target.value })} />}
        </FormField>
      ) : null}
      {v.tipo === "personalizada" ? (
        <>
          <FormField id="informe-cada-dias" label="Cada cuántos días" hint="Entre 7 y 90.">
            {(a) => <Input {...a} name="cada-dias" type="number" inputMode="numeric" min={7} max={90} value={v.cadaDias} disabled={deshabilitado} onChange={(ev) => cambiar({ cadaDias: ev.target.value })} />}
          </FormField>
          <FormField id="informe-desde" label="Primer envío">
            {(a) => <DatePicker {...a} value={v.desde} onChange={(desde) => cambiar({ desde })} desde={new Date()} hasta={hasta} etiquetaCalendario="Elegir el día del primer envío" textoLimpiar={null} />}
          </FormField>
        </>
      ) : null}
      {v.tipo !== "ninguna" ? (
        <FormField id="informe-hora" label="Hora de envío" hint="Formato HH:MM, hora de Madrid.">
          {(a) => <Input {...a} name="hora" type="time" value={v.hora} disabled={deshabilitado} onChange={(ev) => cambiar({ hora: ev.target.value })} />}
        </FormField>
      ) : null}

      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 has-[[data-disabled]]:cursor-not-allowed">
        <Checkbox checked={v.aiSummary} disabled={deshabilitado} onCheckedChange={(c) => cambiar({ aiSummary: c === true })} />
        Incluir un resumen redactado por IA
      </label>
      {informe ? (
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 has-[[data-disabled]]:cursor-not-allowed">
          <Checkbox checked={v.active} disabled={deshabilitado} onCheckedChange={(c) => cambiar({ active: c === true })} />
          Informe activo (desactivado no se programa ningún envío)
        </label>
      ) : null}

      {soloLectura ? null : (
        <div>
          <Button type="submit" disabled={mutacion.isPending}>{mutacion.isPending ? "Guardando…" : informe ? "Guardar cambios" : "Crear informe"}</Button>
        </div>
      )}
    </form>
  );
}
