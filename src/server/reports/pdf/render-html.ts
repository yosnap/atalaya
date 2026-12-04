import type { ReportSectionView, ReportView } from "../../../shared/report-view-schema";

/**
 * HTML autocontenido del informe para el PDF: estilos en línea, sin scripts ni recursos externos (el logo va como
 * `data:`). Todo texto que no es literal de esta plantilla pasa por `esc`: el texto de fuera es dato, nunca marcado.
 */

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (valor: string | number): string => String(valor).replace(/[&<>"']/g, (c) => ESC[c] ?? c);

const formato = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
const n = (valor: number | null): string => (valor === null ? "sin dato" : formato.format(valor));
const eur = (valor: number | null): string => (valor === null ? "sin dato" : `${formato.format(valor)} EUR`);

const TITULOS: Record<ReportSectionView["seccion"], string> = {
  analiticas: "Analíticas",
  objetivos: "Objetivos",
  seo: "SEO",
  campanas: "Campañas",
  estado_tecnico: "Estado técnico",
  anotaciones: "Anotaciones",
};

const FRESCURA = { al_dia: "Datos al día", desfasado: "Datos desfasados", error: "Con errores de lectura" } as const;

/** Variación porcentual con signo; sin base comparable, «sin dato». */
const variacionPdf = (valor: number, anterior: number | null): string => {
  if (anterior === null || anterior === 0) return "sin dato";
  const p = ((valor - anterior) / Math.abs(anterior)) * 100;
  return `${p > 0 ? "+" : ""}${formato.format(p)} %`;
};

const fila = (celdas: (string | number)[], cabecera = false): string => `<tr>${celdas.map((c) => (cabecera ? `<th scope="col">${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join("")}</tr>`;
const tabla = (titulo: string, cabecera: string[], filas: (string | number)[][]): string =>
  `<table><caption>${esc(titulo)}</caption><thead>${fila(cabecera, true)}</thead><tbody>${filas.map((f) => fila(f)).join("")}</tbody></table>`;

function cuerpo(s: ReportSectionView): string {
  switch (s.seccion) {
    case "analiticas":
      return s.fuentes
        .map((f) => tabla(f.fuente, ["Métrica", "Valor", "Periodo anterior", "Variación"], f.metricas.map((m) => [m.nombre, `${n(m.valor)}${m.unidad ? ` ${m.unidad}` : ""}`, m.anterior === null ? "sin dato" : n(m.anterior), variacionPdf(m.valor, m.anterior)])))
        .join("");
    case "objetivos": {
      const filas = s.objetivos.map((o) => [`${o.metrica} (${o.fuente})`, o.periodo, n(o.valor), n(o.objetivo), o.direccion === "minimo" ? "mínimo" : "máximo", o.cumple === null ? "sin datos" : o.cumple ? "sí" : "no"]);
      return filas.length ? tabla("Objetivos", ["Métrica", "Periodo", "Valor", "Objetivo", "Dirección", "¿Cumple?"], filas) : "<p>No hay objetivos definidos para esta web.</p>";
    }
    case "seo":
      return (
        tabla(
          "Resumen SEO",
          ["Concepto", "Valor", "Periodo anterior"],
          [
            ["Posición media", n(s.posicionMedia), s.anterior ? n(s.anterior.posicionMedia) : "sin dato"],
            ["Palabras con posición", n(s.palabrasConPosicion), ""],
            ["Clics en buscadores", n(s.searchConsole.clics), s.anterior ? n(s.anterior.clics) : "sin dato"],
            ["Impresiones en buscadores", n(s.searchConsole.impresiones), s.anterior ? n(s.anterior.impresiones) : "sin dato"],
          ],
        ) + tabla("Problemas abiertos", ["Gravedad", "Total"], [["Crítica", s.problemasAbiertos.critica], ["Alta", s.problemasAbiertos.alta], ["Media", s.problemasAbiertos.media], ["Baja", s.problemasAbiertos.baja]])
      );
    case "campanas":
      return (
        tabla(
          "Resumen de campañas",
          ["Concepto", "Valor", "Periodo anterior"],
          [
            ["Gasto", eur(s.gasto), s.anterior ? eur(s.anterior.gasto) : "sin dato"],
            ["Clics", n(s.clics), s.anterior ? n(s.anterior.clics) : "sin dato"],
            ["Conversiones", n(s.conversiones), s.anterior ? n(s.conversiones) : "sin dato"],
            ["Coste por conversión", eur(s.cpa), s.anterior ? eur(s.anterior.cpa) : "sin dato"],
            ["Retorno de la inversión", s.roas === null ? "sin dato" : n(s.roas), s.anterior && s.anterior.roas !== null ? n(s.anterior.roas) : "sin dato"],
          ],
        ) +
        (s.campanas.length ? tabla("Campañas", ["Plataforma", "Campaña", "Gasto", "Conversiones"], s.campanas.map((c) => [c.plataforma, c.nombre, eur(c.gasto), n(c.conversiones)])) : "") +
        (s.sinConversionAEur ? "<p>Algún gasto no se ha podido convertir a euros y no se incluye en el total.</p>" : "")
      );
    case "estado_tecnico":
      return (
        tabla("Resumen técnico", ["Concepto", "Valor"], [["Páginas comprobadas", n(s.paginasComprobadas)], ["Páginas con avisos", n(s.paginasConAvisos)], ["Hallazgos altos", s.hallazgosGtm.alto], ["Avisos", s.hallazgosGtm.aviso], ["Informativos", s.hallazgosGtm.info]]) +
        (s.hallazgosDestacados.length ? tabla("Hallazgos destacados", ["Gravedad", "Elemento"], s.hallazgosDestacados.map((h) => [h.gravedad, h.elemento])) : "") +
        (s.coreWebVitals.length ? tabla("Core Web Vitals", ["Dispositivo", "LCP", "INP", "CLS"], s.coreWebVitals.map((c) => [c.dispositivo, n(c.lcp), n(c.inp), n(c.cls)])) : "")
      );
    case "anotaciones":
      return s.anotaciones.length
        ? tabla("Anotaciones", ["Fecha", "Texto"], s.anotaciones.map((a) => [a.fecha, a.texto])) + (s.mas > 0 ? `<p>Y ${s.mas} anotación(es) más en este periodo.</p>` : "")
        : "<p>No hay anotaciones en este periodo.</p>";
  }
}

const CSS = `
@page { size: A4; margin: 16mm 14mm; }
* { box-sizing: border-box; }
body { font: 11pt/1.45 -apple-system, "Helvetica Neue", Arial, sans-serif; color: #1a1d21; margin: 0; }
header { display: flex; align-items: center; gap: 12px; border-bottom: 1px solid #c9ced6; padding-bottom: 10px; margin-bottom: 14px; }
header img { max-height: 40px; max-width: 160px; }
h1 { font-size: 20pt; margin: 0 0 2px; }
h2 { font-size: 14pt; margin: 18px 0 4px; }
p { margin: 4px 0; }
.meta { color: #4a5059; font-size: 9.5pt; }
.resumen { border: 1px solid #c9ced6; background: #f4f6f8; padding: 8px 10px; margin: 10px 0; }
table { width: 100%; border-collapse: collapse; margin: 8px 0; page-break-inside: avoid; }
caption { text-align: left; font-weight: 600; padding: 4px 0; }
th, td { border: 1px solid #c9ced6; padding: 4px 8px; text-align: left; font-size: 10pt; }
th { background: #eceff3; }
`;

/** Documento HTML completo del informe. La política de contenido bloquea cualquier recurso que no sea `data:`. */
export function renderReportHtml(vista: ReportView): string {
  const secciones = vista.secciones
    .map((s) => `<section><h2>${esc(TITULOS[s.seccion])}</h2><p class="meta">${esc(FRESCURA[s.frescura.estado])}${s.actualizadoEl ? ` · actualizado el ${esc(s.actualizadoEl.slice(0, 10))}` : ""}</p>${cuerpo(s)}</section>`)
    .join("");
  const omitidas = vista.omitidas.length ? `<p class="meta">Secciones no incluidas por no estar activas: ${esc(vista.omitidas.join(", "))}.</p>` : "";
  const logo = vista.marca.logo ? `<img src="${esc(vista.marca.logo)}" alt="" />` : "";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${esc(vista.nombre)}</title><style>${CSS}</style></head><body>
<header>${logo}<div><h1>${esc(vista.nombre)}</h1><p class="meta">${esc(vista.marca.nombre)} · del ${esc(vista.rango.desde)} al ${esc(vista.rango.hasta)}</p></div></header>
${vista.resumen ? `<div class="resumen"><strong>Resumen</strong><p>${esc(vista.resumen)}</p><p class="meta">Texto redactado con ayuda de IA a partir de los datos del informe.</p></div>` : ""}
${secciones}${omitidas}
</body></html>`;
}
