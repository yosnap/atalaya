import { escapeHtml } from "../connectors/resend/client";

/** Correo saliente: asunto, texto plano y HTML (los clientes de correo ignoran el HTML si falta el texto). */
export interface ReportEmail {
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: string; contentType: "image/png" | "image/jpeg"; contentId: string }[];
}

const LOGO_CID = "logo-marca";
const DATA_LOGO = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/;

/**
 * Paleta del correo. Colores fijos (no tokens de la web): los clientes de correo no admiten variables CSS, y así el
 * contraste está garantizado en claro y en oscuro. Todos los pares texto/fondo superan 4.5:1.
 */
export const COLOR = {
  fondo: "#f4f5f7",
  tarjeta: "#ffffff",
  borde: "#e3e5e9",
  texto: "#1b1f24",
  tenue: "#5b636e",
  acento: "#1f5f4b",
  acentoTexto: "#ffffff",
  codigoFondo: "#f0f3f1",
} as const;

export const FUENTE = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

/** Quita saltos de línea y caracteres de control: un asunto nunca debe poder abrir otra cabecera. */
export const lineaUnica = (texto: string): string =>
  Array.from(texto, (c) => (/\p{Cc}|\p{Zl}|\p{Zp}/u.test(c) ? " " : c)).join("").replace(/\s+/g, " ").trim();

/** Adjunta el logo como `cid:` solo si es un PNG o JPEG en `data:`; devuelve el adjunto y la url embebible. */
export function logoEnLinea(logo: string | null | undefined): { adjunto: ReportEmail["attachments"]; url: string | null } {
  const m = logo ? DATA_LOGO.exec(logo) : null;
  if (!m) return { adjunto: undefined, url: null };
  return {
    url: `cid:${LOGO_CID}`,
    adjunto: [{ filename: m[1] === "image/png" ? "logo.png" : "logo.jpg", content: m[2]!, contentType: m[1] as "image/png" | "image/jpeg", contentId: LOGO_CID }],
  };
}

/**
 * Estructura común de los correos: cabecera con la marca, tarjeta central y pie con el aviso de privacidad.
 * Tablas y estilos en línea porque es lo único que entienden Gmail, Outlook y Apple Mail.
 */
export function disposicion(entrada: { marca: string; logo?: string | null; avance?: string; contenido: string; pie: string }): string {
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
      ? `<img src="${escapeHtml(entrada.logo)}" alt="${marca}" height="32" style="height:32px;width:auto;display:block;border:0" />`
      : `<span style="font-size:16px;font-weight:600;letter-spacing:.01em">${marca}</span>`,
    `</td></tr>`,
    `<tr><td style="padding:28px 24px;font-size:16px;line-height:1.6">${entrada.contenido}</td></tr>`,
    `<tr><td style="padding:16px 24px 24px;border-top:1px solid ${COLOR.borde};font-size:12px;line-height:1.5;color:${COLOR.tenue}">${entrada.pie}</td></tr>`,
    `</table>`,
    `</td></tr></table></body></html>`,
  ].join("");
}

/** Botón de acción: una celda con fondo sólido, que es lo que respeta Outlook. */
export const boton = (enlace: string, texto: string): string =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0"><tr><td style="background:${COLOR.acento};border-radius:8px"><a href="${escapeHtml(enlace)}" rel="noreferrer noopener" style="display:inline-block;padding:12px 22px;font-size:16px;font-weight:600;color:${COLOR.acentoTexto};text-decoration:none">${escapeHtml(texto)}</a></td></tr></table>`;