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
 * Paleta del correo. Colores fijos (no tokens de la web): los clientes de correo no admiten variables CSS, y así el
 * contraste está garantizado en claro y en oscuro. Todos los pares texto/fondo superan 4.5:1.
 */
const COLOR = {
  fondo: "#f4f5f7",
  tarjeta: "#ffffff",
  borde: "#e3e5e9",
  texto: "#1b1f24",
  tenue: "#5b636e",
  acento: "#1f5f4b",
  acentoTexto: "#ffffff",
  codigoFondo: "#f0f3f1",
} as const;

const FUENTE = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

/**
 * Estructura común de los correos: cabecera con la marca, tarjeta central y pie con el aviso de privacidad.
 * Tablas y estilos en línea porque es lo único que entienden Gmail, Outlook y Apple Mail.
 */
function disposicion(entrada: { marca: string; logo?: string | null; avance?: string; contenido: string; pie: string }): string {
  const marca = escapeHtml(entrada.marca);
  return [
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${marca}</title></head>`,
    `<body style="margin:0;padding:0;background:${COLOR.fondo};color:${COLOR.texto};font-family:${FUENTE};-webkit-font-smoothing:antialiased">`,
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(entrada.avance ?? "")}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLOR.fondo};padding:24px 12px">`,
    `<tr><td align="center">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${COLOR.tarjeta};border:1px solid ${COLOR.borde};border-radius:12px;overflow:hidden">`,
    `<tr><td style="padding:20px 24px;border-bottom:1px solid ${COLOR.borde}">`,
    entrada.logo
      ? `<img src="cid:${LOGO_CID}" alt="${marca}" height="32" style="height:32px;width:auto;display:block;border:0" />`
      : `<span style="font-size:16px;font-weight:600;letter-spacing:.01em">${marca}</span>`,
    `</td></tr>`,
    `<tr><td style="padding:28px 24px;font-size:16px;line-height:1.6">${entrada.contenido}</td></tr>`,
    `<tr><td style="padding:16px 24px 24px;border-top:1px solid ${COLOR.borde};font-size:12px;line-height:1.5;color:${COLOR.tenue}">${entrada.pie}</td></tr>`,
    `</table>`,
    `</td></tr></table></body></html>`,
  ].join("");
}

/** Botón de acción: una celda con fondo sólido, que es lo que respeta Outlook. */
const boton = (enlace: string, texto: string): string =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0"><tr><td style="background:${COLOR.acento};border-radius:8px"><a href="${escapeHtml(enlace)}" rel="noreferrer noopener" style="display:inline-block;padding:12px 22px;font-size:16px;font-weight:600;color:${COLOR.acentoTexto};text-decoration:none">${escapeHtml(texto)}</a></td></tr></table>`;

/**
 * Correo del informe: solo el enlace y el periodo, sin datos del informe ni código de acceso (el código va en otro
 * correo cuando el cliente lo pide). Los textos que vienen de fuera se escapan en el HTML y se aplanan en el asunto.
 */
export function buildReportEmail(entrada: ReportEmailInput): ReportEmail {
  const marca = lineaUnica(entrada.marca) || "Atalaya";
  const informe = lineaUnica(entrada.informe);
  const periodo = `del ${entrada.periodo.desde} al ${entrada.periodo.hasta}`;
  const subject = lineaUnica(`${informe} · ${marca}`).slice(0, 200);
  const logo = entrada.logo ? DATA_LOGO.exec(entrada.logo) : null;
  const text = [
    `Ya está disponible el informe «${informe}», ${periodo}.`,
    `Ábrelo desde este enlace:\n${entrada.enlace}`,
    "Para entrar te pediremos un código de un solo uso que te enviaremos a este mismo correo. El enlace es personal: no lo reenvíes.",
    marca,
  ].join("\n\n");
  const html = disposicion({
    marca,
    logo: logo?.[0] ?? null,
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
  const attachments = logo ? [{ filename: logo[1] === "image/png" ? "logo.png" : "logo.jpg", content: logo[2]!, contentType: logo[1] as "image/png" | "image/jpeg", contentId: LOGO_CID }] : undefined;
  return { subject, text, html, ...(attachments ? { attachments } : {}) };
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
  const logo = entrada.logo ? DATA_LOGO.exec(entrada.logo) : null;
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
    logo: logo?.[0] ?? null,
    avance: `Tu código: ${codigo}`,
    contenido: [
      `<p style="margin:0 0 16px">Tu código de acceso al informe es:</p>`,
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLOR.codigoFondo};border:1px solid ${COLOR.borde};border-radius:10px"><tr><td align="center" style="padding:18px 12px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:.18em;color:${COLOR.texto}"><span style="display:inline-block;padding:0 2px">${digitos}</span></td></tr></table>`,
      `<p style="margin:16px 0 0;color:${COLOR.tenue};font-size:14px">Caduca en <strong>${entrada.minutos} minutos</strong> y solo sirve una vez. Si no lo has pedido, ignora este mensaje.</p>`,
    ].join(""),
    pie: `Por seguridad no escribas este código en ningún sitio que no sea la página del informe.`,
  });
  const attachments = logo ? [{ filename: logo[1] === "image/png" ? "logo.png" : "logo.jpg", content: logo[2]!, contentType: logo[1] as "image/png" | "image/jpeg", contentId: LOGO_CID }] : undefined;
  return { subject, text, html, ...(attachments ? { attachments } : {}) };
}
