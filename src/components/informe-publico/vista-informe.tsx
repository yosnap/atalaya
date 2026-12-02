import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { formatearFechaHora } from "@/lib/format";
import { REPORT_PERIOD_LABELS, REPORT_SECTION_LABELS } from "@/shared/report-schema";
import type { ReportView } from "@/shared/report-view-schema";
import { SeccionInforme } from "./secciones";

const dia = (d: string) => d.split("-").reverse().join("/");

/** Informe de marca blanca: título, periodo, secciones y salida. Sin marca de Atalaya. */
export function VistaInforme({ informe, saliendo, onSalir, acciones }: { informe: ReportView; saliendo: boolean; onSalir: () => void; acciones?: ReactNode }) {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="mb-3 flex items-center gap-3">
            {informe.marca.logo ? <img src={informe.marca.logo} alt="" className="max-h-12 max-w-40 object-contain" /> : null}
            <p className="font-medium">{informe.marca.nombre}</p>
          </div>
          <h1 className="text-xl font-semibold">{informe.nombre}</h1>
          <p className="mt-1 text-tenue">
            {REPORT_PERIOD_LABELS[informe.periodo]}: del {dia(informe.rango.desde)} al {dia(informe.rango.hasta)}. Generado el {formatearFechaHora(informe.generadoEl, "Europe/Madrid")} (hora de Madrid).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {acciones}
          <Button type="button" variant="secondary" disabled={saliendo} onClick={onSalir}>
            Salir
          </Button>
        </div>
      </header>
      {informe.omitidas.length > 0 ? (
        <p className="text-tenue">
          Secciones no disponibles ahora: {informe.omitidas.map((o) => REPORT_SECTION_LABELS[o as keyof typeof REPORT_SECTION_LABELS] ?? o).join(", ")}.
        </p>
      ) : null}
      {informe.resumen ? (
        <section aria-labelledby="resumen-titulo" className="rounded-lg border border-borde p-4">
          <h2 id="resumen-titulo" className="font-semibold">Resumen</h2>
          <p className="mt-2 whitespace-pre-line">{informe.resumen}</p>
          <p className="mt-2 text-sm text-tenue">Resumen generado automáticamente.</p>
        </section>
      ) : null}
      {informe.secciones.length === 0 ? <p className="text-tenue">Este informe no tiene secciones con datos todavía.</p> : null}
      {informe.secciones.map((s) => (
        <SeccionInforme key={s.seccion} seccion={s} />
      ))}
    </main>
  );
}
