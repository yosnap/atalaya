import { escapeHtml } from "../connectors/resend/client";

export interface ReportEmailInput {
  /** Nombre de la marca del espacio (marca blanca). */
  marca: string;
  informe: string;
  periodo: { desde: string; hasta: string };
  enlace: string;
}

export interface ReportEmail {
  subject: string;
  text: string;
  html: string;
}

/** Quita saltos de línea y caracteres de control: un asunto nunca debe poder abrir otra cabecera. */
const lineaUnica = (texto: string): string => Array.from(texto, (c) => (/\p{Cc}|\p{Zl}|\p{Zp}/u.test(c) ? " " : c)).join("").replace(/\s+/g, " ").trim();

/**
 * Correo del informe: solo el enlace y el periodo, sin datos del informe ni código de acceso (el código va en otro
 * correo cuando el cliente lo pide). Los textos que vienen de fuera se escapan en el HTML y se aplanan en el asunto.
 */
export function buildReportEmail(entrada: ReportEmailInput): ReportEmail {
  const marca = lineaUnica(entrada.marca) || "Atalaya";
  const informe = lineaUnica(entrada.informe);
  const periodo = `del ${entrada.periodo.desde} al ${entrada.periodo.hasta}`;
  const subject = lineaUnica(`${informe} · ${marca}`).slice(0, 200);
  const text = [
    `Ya está disponible el informe «${informe}», ${periodo}.`,
    `Ábrelo desde este enlace:\n${entrada.enlace}`,
    "Para entrar te pediremos un código de un solo uso que te enviaremos a este mismo correo. El enlace es personal: no lo reenvíes.",
    marca,
  ].join("\n\n");
  const html = [
    `<p>Ya está disponible el informe «${escapeHtml(informe)}», ${escapeHtml(periodo)}.</p>`,
    `<p><a href="${escapeHtml(entrada.enlace)}" rel="noreferrer noopener">Abrir el informe</a></p>`,
    `<p>Para entrar te pediremos un código de un solo uso que te enviaremos a este mismo correo. El enlace es personal: no lo reenvíes.</p>`,
    `<p>${escapeHtml(marca)}</p>`,
  ].join("");
  return { subject, text, html };
}
