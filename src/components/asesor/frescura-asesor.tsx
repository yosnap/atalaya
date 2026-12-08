import { InlineNotice } from "@/components/inline-notice";
import type { AsesorUi } from "@/shared/asesor-ui";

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

/** Aviso de frescura del asesor: si un dato va con retraso se dice antes de preguntar, no después. */
export function FrescuraAsesor({ fuentes, periodo }: { fuentes: AsesorUi["fuentes"]; periodo: AsesorUi["periodo"] }) {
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