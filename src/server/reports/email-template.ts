import { escapeHtml } from "../connectors/resend/client";

export interface ReportEmailInput {
  /** Nombre de la marca del espacio (marca blanca). */
  marca: string;
  informe: string;
  periodo: { desde: string; hasta: string };
  enlace: string;
  /** Logo del espacio como `data:` PNG o JPEG. Va adjunto en línea (`cid:`), nunca como URL externa. */
  logo?: string | null;
}

export interface ReportEmail {
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: string; contentType: "image/png" | "image/jpeg"; contentId: string }[];
}

const LOGO_CID = "logo-marca";
const DATA_LOGO = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/;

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
  const logo = entrada.logo ? DATA_LOGO.exec(entrada.logo) : null;
  const html = [
    ...(logo ? [`<p><img src="cid:${LOGO_CID}" alt="${escapeHtml(marca)}" style="max-height:48px;max-width:200px" /></p>`] : []),
    `<p>Ya está disponible el informe «${escapeHtml(informe)}», ${escapeHtml(periodo)}.</p>`,
    `<p><a href="${escapeHtml(entrada.enlace)}" rel="noreferrer noopener">Abrir el informe</a></p>`,
    `<p>Para entrar te pediremos un código de un solo uso que te enviaremos a este mismo correo. El enlace es personal: no lo reenvíes.</p>`,
    `<p>${escapeHtml(marca)}</p>`,
  ].join("");
  const attachments = logo ? [{ filename: logo[1] === "image/png" ? "logo.png" : "logo.jpg", content: logo[2]!, contentType: logo[1] as "image/png" | "image/jpeg", contentId: LOGO_CID }] : undefined;
  return { subject, text, html, ...(attachments ? { attachments } : {}) };
}
