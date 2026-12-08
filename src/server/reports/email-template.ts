import { escapeHtml } from "../connectors/resend/client";
import { COLOR, boton, disposicion, lineaUnica, logoEnLinea, type ReportEmail } from "../mail/plantilla";

export type { ReportEmail };

export interface ReportEmailInput {
  /** Nombre de la marca del espacio (marca blanca). */
  marca: string;
  informe: string;
  periodo: { desde: string; hasta: string };
  enlace: string;
  /** Logo del espacio como `data:` PNG o JPEG. Va adjunto en línea (`cid:`), nunca como URL externa. */
  logo?: string | null;
}

/**
 * Correo del informe: solo el enlace y el periodo, sin datos del informe ni código de acceso (el código va en otro
 * correo cuando el cliente lo pide). Los textos que vienen de fuera se escapan en el HTML y se aplanan en el asunto.
 */
export function buildReportEmail(entrada: ReportEmailInput): ReportEmail {
  const marca = lineaUnica(entrada.marca) || "Atalaya";
  const informe = lineaUnica(entrada.informe);
  const periodo = `del ${entrada.periodo.desde} al ${entrada.periodo.hasta}`;
  const subject = lineaUnica(`${informe} · ${marca}`).slice(0, 200);
  const logo = logoEnLinea(entrada.logo);
  const text = [
    `Ya está disponible el informe «${informe}», ${periodo}.`,
    `Ábrelo desde este enlace:\n${entrada.enlace}`,
    "Para entrar te pediremos un código de un solo uso que te enviaremos a este mismo correo. El enlace es personal: no lo reenvíes.",
    marca,
  ].join("\n\n");
  const html = disposicion({
    marca,
    logo: logo.url,
    avance: `${informe}, ${periodo}.`,
    contenido: [
      `<p style="margin:0 0 8px;font-size:18px;font-weight:600">Tu informe ya está disponible</p>`,
      `<p style="margin:0 0 4px">${escapeHtml(informe)}</p>`,
      `<p style="margin:0;color:${COLOR.tenue}">${escapeHtml(periodo)}</p>`,
      boton(entrada.enlace, "Abrir el informe"),
      `<p style="margin:0;color:${COLOR.tenue};font-size:14px">Para entrar te pediremos un <strong>código de un solo uso</strong> que te enviaremos a este mismo correo. El enlace es personal: no lo reenvíes.</p>`,
    ].join(""),
    pie: `Te enviamos este correo porque este informe se comparte contigo. Si no lo esperabas, puedes ignorarlo.`,
  });
  return { subject, text, html, ...(logo.adjunto ? { attachments: logo.adjunto } : {}) };
}

export interface AccessCodeEmailInput {
  marca: string;
  codigo: string;
  minutos: number;
  logo?: string | null;
}

/** Correo del código de un solo uso: el código, grande y legible, y cuándo caduca. */
export function buildAccessCodeEmail(entrada: AccessCodeEmailInput): ReportEmail {
  const marca = lineaUnica(entrada.marca) || "Atalaya";
  const codigo = Array.from(entrada.codigo).filter((c) => /[0-9]/.test(c)).join("");
  const logo = logoEnLinea(entrada.logo);
  const subject = `${codigo} es tu código de acceso · ${marca}`.slice(0, 200);
  const text = [
    `Tu código de acceso al informe es ${codigo}.`,
    `Caduca en ${entrada.minutos} minutos y solo sirve una vez.`,
    "Si no lo has pedido, ignora este mensaje.",
    marca,
  ].join("\n\n");
  const digitos = codigo.split("").join("</span><span style=\"display:inline-block;padding:0 2px\">");
  const html = disposicion({
    marca,
    logo: logo.url,
    avance: `Tu código: ${codigo}`,
    contenido: [
      `<p style="margin:0 0 16px">Tu código de acceso al informe es:</p>`,
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLOR.codigoFondo};border:1px solid ${COLOR.borde};border-radius:10px"><tr><td align="center" style="padding:18px 12px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:.18em;color:${COLOR.texto}"><span style="display:inline-block;padding:0 2px">${digitos}</span></td></tr></table>`,
      `<p style="margin:16px 0 0;color:${COLOR.tenue};font-size:14px">Caduca en <strong>${entrada.minutos} minutos</strong> y solo sirve una vez. Si no lo has pedido, ignora este mensaje.</p>`,
    ].join(""),
    pie: `Por seguridad no escribas este código en ningún sitio que no sea la página del informe.`,
  });
  return { subject, text, html, ...(logo.adjunto ? { attachments: logo.adjunto } : {}) };
}