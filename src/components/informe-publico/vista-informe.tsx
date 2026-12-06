import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { formatearFechaHora } from "@/lib/format";
import { REPORT_PERIOD_LABELS, REPORT_SECTION_LABELS } from "@/shared/report-schema";
import type { ReportView } from "@/shared/report-view-schema";
import { SeccionInforme } from "./secciones";

const dia = (d: string) => d.split("-").reverse().join("/");

/**
 * Informe de marca blanca. Se lee como un documento, no como un panel: una sola superficie con reglas finas,
 * jerarquía por tamaño y peso, cifras tabulares y ningún elemento que compita con los datos. Sin marca de Atalaya.
 */
export function VistaInforme({
  informe,
  saliendo = false,
  onSalir,
  acciones,
  modo = "publico",
}: {
  informe: ReportView;
  saliendo?: boolean;
  onSalir?: () => void;
  acciones?: ReactNode;
  /** `previa` es la vista del panel: banda de aviso y sin la acción de salir del cliente. */
  modo?: "publico" | "previa";
}) {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6">
      {modo === "previa" ? (
        <p className="mb-4 rounded-[4px] border border-linea-fuerte bg-panel px-4 py-3 text-sm print:hidden">
          <strong className="font-semibold">Vista previa.</strong> Así lo verá el cliente. No crea enlaces, no envía nada y no gasta IA.
        </p>
      ) : null}
      <article className="rounded-[4px] border border-linea bg-panel px-5 py-8 sm:px-10 sm:py-10">
        <header className="flex flex-col gap-6">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <div className="flex items-center gap-3">
              {informe.marca.logo ? <img src={informe.marca.logo} alt="" className="max-h-8 max-w-36 object-contain" /> : null}
              <p className="text-base font-semibold leading-none">{informe.marca.nombre}</p>
            </div>
            <div className="flex flex-wrap gap-2 print:hidden">
              {acciones}
              {modo === "publico" && onSalir ? (
                <Button type="button" variant="secondary" size="sm" disabled={saliendo} onClick={onSalir}>
                  Salir
                </Button>
              ) : null}
            </div>
          </div>
          <div>
            <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{informe.nombre}</h1>
            <p className="mt-2 text-sm text-tenue">
              {REPORT_PERIOD_LABELS[informe.periodo]}: del <span className="font-mono tabular-nums">{dia(informe.rango.desde)}</span> al{" "}
              <span className="font-mono tabular-nums">{dia(informe.rango.hasta)}</span>. Generado el{" "}
              <span className="font-mono tabular-nums">{formatearFechaHora(informe.generadoEl, "Europe/Madrid")}</span> (hora de Madrid).
            </p>
          </div>
        </header>

        {informe.resumen ? (
          <section aria-labelledby="resumen-titulo" className="mt-8 border-t border-linea pt-6">
            <h2 id="resumen-titulo" className="text-[0.75rem] font-medium uppercase tracking-[0.08em] text-tenue">
              Resumen
            </h2>
            <p className="mt-3 max-w-[68ch] text-[0.9375rem] leading-relaxed">{informe.resumen}</p>
            <p className="mt-3 text-xs text-tenue">Resumen generado automáticamente a partir de las cifras de este informe.</p>
          </section>
        ) : null}

        {informe.omitidas.length > 0 ? (
          <p className="mt-6 text-sm text-tenue">
            Secciones sin datos en este periodo: {informe.omitidas.map((o) => REPORT_SECTION_LABELS[o as keyof typeof REPORT_SECTION_LABELS] ?? o).join(", ")}.
          </p>
        ) : null}

        {informe.secciones.length === 0 ? <p className="mt-6 text-sm text-tenue">Este informe todavía no tiene secciones con datos.</p> : null}

        {informe.secciones.map((s) => (
          <SeccionInforme key={s.seccion} seccion={s} />
        ))}

        <footer className="mt-10 border-t border-linea pt-4 text-xs text-tenue">
          <p>
            Cifras leídas de las plataformas conectadas y agregadas por día. Si una fuente va con retraso, se indica junto a su
            sección: nunca se presenta un dato viejo como actual.
          </p>
        </footer>
      </article>
    </main>
  );
}
