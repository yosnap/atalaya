import { escapeHtml } from "../connectors/resend/client";
import { COLOR, boton, disposicion, lineaUnica, type ReportEmail } from "./plantilla";
import { COLLABORATOR_PERMISSION_LABELS, type CollaboratorPermission } from "../../shared/collaborators";

export interface InvitationEmailInput {
  /** Nombre de la web a la que se invita. */
  web: string;
  /** Enlace completo de aceptación con el token. */
  enlace: string;
  /** Días que tarda en caducar la invitación. */
  dias: number;
  /** Permisos concedidos, para que la persona sepa a qué accede antes de entrar. */
  permisos?: CollaboratorPermission[];
}

/**
 * Correo de invitación a colaborar: la web, el enlace (caduco y de un solo uso) y los permisos. No explica el
 * producto más allá de lo necesario: los textos que vienen de fuera se escapan y se aplanan en el asunto.
 */
export function buildInvitationEmail(entrada: InvitationEmailInput): ReportEmail {
  const web = lineaUnica(entrada.web) || "una web";
  const subject = lineaUnica(`Invitación para colaborar en «${web}» · Atalaya`).slice(0, 200);
  const permisos = (entrada.permisos ?? []).map((p) => COLLABORATOR_PERMISSION_LABELS[p]);
  const listado = permisos.map((p) => p.titulo).join(", ");
  const text = [
    `Te han invitado a colaborar en la web «${web}».`,
    permisos.length > 0 ? `Con esa invitación podrás: ${listado}.` : "",
    `Acepta la invitación y pon tu contraseña para entrar:\n${entrada.enlace}`,
    `El enlace caduca en ${entrada.dias} días y solo sirve una vez.`,
    "Si no esperabas esta invitación, ignora este mensaje.",
    "Atalaya",
  ]
    .filter((linea) => linea !== "")
    .join("\n\n");
  const html = disposicion({
    marca: "Atalaya",
    avance: `Invitación para colaborar en «${web}».`,
    contenido: [
      `<p style="margin:0 0 8px;font-size:18px;font-weight:600">Te han invitado a colaborar</p>`,
      `<p style="margin:0 0 4px">Web: <strong>${escapeHtml(web)}</strong></p>`,
      permisos.length > 0
        ? `<p style="margin:8px 0 0;color:${COLOR.tenue};font-size:14px">Con esta invitación podrás: ${escapeHtml(listado)}.</p>`
        : "",
      boton(entrada.enlace, "Aceptar la invitación"),
      `<p style="margin:0;color:${COLOR.tenue};font-size:14px">El enlace caduca en <strong>${entrada.dias} días</strong> y solo sirve una vez. Al aceptarlo pondrás tu contraseña y ya estarás dentro.</p>`,
    ]
      .filter((parte) => parte !== "")
      .join(""),
    pie: `Si no esperabas esta invitación, ignora este mensaje: no se ha hecho nada hasta que aceptes el enlace.`,
  });
  return { subject, text, html };
}