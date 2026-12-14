import { ZodError } from "zod";
import { ApiKeyNotFoundError, KeyPermissionError } from "../auth/api-keys";
import { ConnectorInactiveError, ModuleDisabledError } from "../connectors/connector";
import { CrmdevKeyRequiredError } from "../connectors/crmdev/account";
import { CrmdevError } from "../connectors/crmdev/client";
import { CrmdevSelectionError } from "../connectors/crmdev/link";
import { GooglePublicKeyInvalidError, GooglePublicKeyTransientError } from "../sources/google-public/account";
import { AuthExpiredError, NotFoundError, QuotaExceededError, TransientError } from "../connectors/source-reader";
import { BudgetExceededError, DuplicateReservationError } from "../seo/budget";
import { FeatureDisabledError } from "../seo/feature-disabled";
import { SEO_FEATURE_LABELS } from "../../shared/seo";
import { SeoAuditInProgressError, SeoKeywordInvalidError, SeoKeywordLimitError } from "../db/repositories/seo";
import { DataforseoRejectedError } from "../sources/dataforseo/envelope";
import { DataforseoAccountRequiredError } from "../sources/dataforseo/account";
import { AiDailyLimitError, AiGeneracionEnCursoError, AsesorApagadoError } from "../seo/advisor-errors";
import { MENSAJE_MOTIVO } from "../../shared/asesor-ui";
import { ClarityError } from "../sources/clarity/link";
import { CloudflareError } from "../sources/cloudflare/zones";
import { GoogleResourceError } from "../sources/google/resources";
import { ExternalRefTakenError, SiteDomainTakenError, SiteNotFoundError } from "../db";
import { CompetidoresLimiteError } from "../db/repositories/seo-competitors";
import { GeoModelosLimiteError, GeoPreguntaInvalidaError, GeoPreguntasLimiteError } from "../db/repositories/seo-geo";
import { ExclusionesLimiteError, ExclusionNoEncontradaError } from "../seo/exclusiones";
import { WatchedUrlLimitError } from "../db/repositories/uptime";
import { ConnectionNotFoundError, ProviderAccountNotFoundError, ReportNotFoundError } from "../db/errors";
import { AlertItemNotFoundError, ArchivedGoalRuleError, BuiltinRuleError, CampaignRuleError } from "../db/repositories/alerts";
import { fieldsFromZod } from "../http/api-error";
import { AccountChangedError, PendingActionNotFoundError, SnapshotChangedError } from "../db/repositories/writes";
import { TooManyPreviewsError, WriteDefinitivelyFailedError } from "../writes/service";
import { ContrasenaInvalidaError, CredencialesInvalidasError, InvitacionInvalidaError } from "../invitations/invitations";
import type { ErrorUi } from "../../shared/ui-contract";

/** Falta una sesión válida o el usuario no pertenece a ningún espacio. */
export class SesionCaducadaError extends Error {
  constructor() {
    super("La sesión ha caducado.");
    this.name = "SesionCaducadaError";
  }
}

/** El rol del usuario no permite gestionar conexiones con plataformas externas. */
export class ConexionPermissionError extends Error {
  constructor() {
    super("Solo el propietario y los administradores pueden gestionar las conexiones.");
    this.name = "ConexionPermissionError";
  }
}

/** La persona no tiene acceso a esta web (colaborador sin ese permiso). */
export class SinPermisoError extends Error {
  constructor() {
    super("No tienes acceso a esta web.");
    this.name = "SinPermisoError";
  }
}

/** El rol del usuario no permite editar los datos de una web. */
export class WebPermissionError extends Error {
  constructor() {
    super("Solo el propietario y los administradores pueden editar una web.");
    this.name = "WebPermissionError";
  }
}

/** Solo los gestores del espacio gestionan colaboradores e invitaciones. */
export class ColaboradoresPermissionError extends Error {
  constructor() {
    super("Solo el propietario y los administradores pueden gestionar los colaboradores.");
    this.name = "ColaboradoresPermissionError";
  }
}

/** La persona con ese correo ya es colaboradora activa de esa web. */
export class ColaboradorYaActivoError extends Error {
  constructor() {
    super("Esa persona ya es colaboradora de esta web.");
    this.name = "ColaboradorYaActivoError";
  }
}

/** La invitación ya no está pendiente (usada, revocada o caducada). */
export class InvitacionNoEncontradaError extends Error {
  constructor() {
    super("Esa invitación ya no está pendiente.");
    this.name = "InvitacionNoEncontradaError";
  }
}

/** El correo de invitación no se pudo enviar; la invitación queda anulada y se puede reintentar. */
export class CorreoNoEnviadoError extends Error {
  constructor() {
    super("No se ha podido enviar el correo de invitación.");
    this.name = "CorreoNoEnviadoError";
  }
}

/** Se superó una ventana de límites en una ruta pública (aceptación de invitaciones). */
export class LimitePeticionesError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super(`Has superado el límite de intentos. Vuelve a intentarlo en ${Math.ceil(retryAfterSeconds)} segundos.`);
    this.name = "LimitePeticionesError";
  }
}

/** Hay demasiadas URLs pedidas esperando inspección: el trabajador las atiende dentro de la cuota diaria. */
export class InspeccionesPendientesError extends Error {
  constructor(readonly maximo: number) {
    super(`Ya hay ${maximo} URLs esperando inspección. Se atienden en la próxima pasada del trabajador, dentro de la cuota diaria; vuelve a pedir más cuando se vacíen.`);
    this.name = "InspeccionesPendientesError";
  }
}

/** Se pidió enriquecer consultas que no están en el informe de esa web y rango. */
export class ConsultaDesconocidaError extends Error {
  constructor(readonly consultas: readonly string[]) {
    super("Alguna de las consultas no está en el informe de esta web. Recarga la pantalla y vuelve a elegirlas.");
    this.name = "ConsultaDesconocidaError";
  }
}

/** DataForSEO cobró el lote pero no se pudo guardar el resultado. */
export class EnriquecimientoSinGuardarError extends Error {
  constructor(readonly costeUsd: number) {
    super(`El lote se ha cobrado (${costeUsd.toFixed(4)} USD) pero no se ha podido guardar. Pulsa «Enriquecer» de nuevo: se guardará sin volver a cobrar.`);
    this.name = "EnriquecimientoSinGuardarError";
  }
}

/** El rol del usuario no permite escribir objetivos, reglas ni anotaciones. */
export class AnaliticasPermissionError extends Error {
  constructor() {
    super("Solo el propietario y los administradores pueden cambiar objetivos, reglas y anotaciones.");
    this.name = "AnaliticasPermissionError";
  }
}

/** El rol del usuario no permite cambiar la marca de los informes. */
export class MarcaPermissionError extends Error {
  constructor() {
    super("Solo el propietario y los administradores pueden cambiar la marca de los informes.");
    this.name = "MarcaPermissionError";
  }
}

/** El rol del usuario no permite activar o desactivar los resúmenes por IA. */
export class ResumenesIaPermissionError extends Error {
  constructor() {
    super("Solo el propietario y los administradores pueden activar o desactivar los resúmenes por IA.");
    this.name = "ResumenesIaPermissionError";
  }
}

/** El módulo de analíticas está apagado: las lecturas salen vacías y no se escribe nada. */
export class ModuloApagadoError extends Error {
  constructor() {
    super("El módulo de analíticas está apagado.");
    this.name = "ModuloApagadoError";
  }
}

/** El rol del usuario no permite cambiar palabras clave, auditorías ni la cuenta de DataForSEO. */
export class SeoPermissionError extends Error {
  constructor() {
    super("Solo el propietario y los administradores pueden cambiar el SEO.");
    this.name = "SeoPermissionError";
  }
}

/** La palabra investigada ya no está en el histórico de esta web (podada o de otra web). */
export class InvestigacionFilaNoEncontradaError extends Error {
  constructor() {
    super("Esa palabra ya no está en el histórico de investigaciones.");
    this.name = "InvestigacionFilaNoEncontradaError";
  }
}

/** El competidor no existe en esta web (o es de otra). */
export class PreguntaIaNoEncontradaError extends Error {
  constructor() {
    super("Esa pregunta ya no existe en esta web.");
    this.name = "PreguntaIaNoEncontradaError";
  }
}

export class CompetidorNoEncontradoError extends Error {
  constructor() {
    super("Ese competidor ya no existe en esta web.");
    this.name = "CompetidorNoEncontradoError";
  }
}

/** El dominio que se quiere seguir como competidor es el de la propia web. */
export class CompetidorPropioError extends Error {
  constructor() {
    super("Ese es el dominio de esta web: un competidor tiene que ser otro dominio.");
    this.name = "CompetidorPropioError";
  }
}

/** Un plan que no existe, o que es de otra web: para la sesión, no existe. */
export class PlanNoEncontradoError extends Error {
  constructor() {
    super("El plan no existe o no es de esta web.");
    this.name = "PlanNoEncontradoError";
  }
}

/** El módulo SEO está apagado en la web: las lecturas salen vacías y no se escribe nada. */
export class SeoModuloApagadoError extends Error {
  constructor() {
    super("El módulo SEO está apagado.");
    this.name = "SeoModuloApagadoError";
  }
}

/** Activar el seguimiento en otro dispositivo no cabe en el tope de palabras o en el presupuesto del mes. */
export class RangosActivacionRechazadaError extends Error {
  constructor(
    readonly motivo: "tope_palabras" | "presupuesto",
    readonly proyectadoUsd: number,
    readonly presupuestoUsd: number,
    readonly diasRestantes: number,
  ) {
    super(
      motivo === "tope_palabras"
        ? "Ya sigues el máximo de palabras clave activas: cada dispositivo cuenta como una. Quita alguna antes de activar otro dispositivo."
        : `Activar este dispositivo llevaría el gasto del mes a ${proyectadoUsd.toFixed(2)} USD, por encima del presupuesto de ${presupuestoUsd.toFixed(2)} USD (quedan ${diasRestantes} días de mes). Sube el presupuesto en Integraciones o quita palabras.`,
    );
    this.name = "RangosActivacionRechazadaError";
  }
}

/** Encender una función supera el tope mensual y la persona no ha confirmado el aviso. */
export class ConsumoSuperaTopeError extends Error {
  constructor(
    readonly proyectadoUsd: number,
    readonly topeUsd: number,
  ) {
    super(`Con esto el gasto previsto del mes sería ${proyectadoUsd.toFixed(2)} USD y el tope es ${topeUsd.toFixed(2)} USD. Confirma el aviso para encender la función igualmente.`);
    this.name = "ConsumoSuperaTopeError";
  }
}

/** El rol del usuario no permite cambiar las alertas de campañas. */
export class CampanasPermissionError extends Error {
  constructor() {
    super("Solo el propietario y los administradores pueden cambiar las alertas de campañas.");
    this.name = "CampanasPermissionError";
  }
}

/** El módulo de campañas está apagado en la web: las lecturas salen vacías y no se escribe nada. */
export class CampanasModuloApagadoError extends Error {
  constructor() {
    super("El módulo de campañas está apagado.");
    this.name = "CampanasModuloApagadoError";
  }
}

export interface ErrorUiMapeado {
  error: ErrorUi;
  /** Nivel con el que se registra; los errores inesperados son `error`. */
  nivel: "warn" | "error";
}

/** Nombres de campo de la interfaz para las rutas de los esquemas compartidos. */
function campoUi(ruta: string): string {
  return ruta.split(".")[0] ?? ruta;
}

function camposDeZod(error: ZodError): Record<string, string[]> {
  const campos: Record<string, string[]> = {};
  for (const [ruta, mensajes] of Object.entries(fieldsFromZod(error))) {
    const campo = campoUi(ruta);
    campos[campo] = [...(campos[campo] ?? []), ...mensajes];
  }
  return campos;
}

/**
 * Traduce cualquier fallo de una función de servidor a un error que la interfaz sabe mostrar.
 * Los mensajes dicen qué está mal y cómo corregirlo; nada técnico llega al navegador.
 */
export function mapUiError(error: unknown): ErrorUiMapeado {
  if (error instanceof SesionCaducadaError) {
    return {
      nivel: "warn",
      error: { code: "sesion_caducada", message: "Tu sesión ha caducado. Identifícate de nuevo para continuar." },
    };
  }
  if (error instanceof ZodError) {
    const fields = camposDeZod(error);
    return {
      nivel: "warn",
      error: { code: "validacion", message: "Revisa los campos marcados y vuelve a intentarlo.", fields },
    };
  }
  if (error instanceof DataforseoAccountRequiredError) {
    return {
      nivel: "warn",
      error: { code: "datos_seo_sin_cuenta", message: "Conecta la cuenta de Datos SEO avanzados en Integraciones antes de seguir: sin ella esta operación no se puede hacer." },
    };
  }
  if (error instanceof AsesorApagadoError) {
    return { nivel: "warn", error: { code: `asesor_${error.motivo}`, message: MENSAJE_MOTIVO[error.motivo] } };
  }
  if (error instanceof AiGeneracionEnCursoError) {
    return {
      nivel: "warn",
      error: { code: "validacion", message: "Ya hay una respuesta en curso en esta conversación. Espera a que termine o cancélala." },
    };
  }
  if (error instanceof AiDailyLimitError) {
    return {
      nivel: "warn",
      error: {
        code: "asesor_tope",
        message: error.personal
          ? `Has usado las ${error.tope} preguntas de hoy: es tu cota diaria, la mitad del tope del espacio. El tope se puede subir en Configuración.`
          : `Has usado las ${error.tope} preguntas de hoy del asesor. El tope se puede subir en Configuración.`,
      },
    };
  }
  if (error instanceof SiteDomainTakenError) {
    return {
      nivel: "warn",
      error: {
        code: "dominio_duplicado",
        message: "Ese dominio ya está dado de alta en este espacio.",
        fields: { domain: [`Ya existe una web con el dominio ${error.domain}. Escribe otro dominio o abre la que ya existe.`] },
      },
    };
  }
  if (error instanceof ExternalRefTakenError) {
    return {
      nivel: "warn",
      error: { code: "referencia_duplicada", message: "Una referencia externa ya está asignada a otra web de este espacio." },
    };
  }
  if (error instanceof KeyPermissionError) {
    return {
      nivel: "warn",
      error: {
        code: "sin_permiso",
        message: "Solo el propietario y los administradores del espacio pueden gestionar las claves de API.",
      },
    };
  }
  if (error instanceof SinPermisoError) {
    return { nivel: "warn", error: { code: "sin_permiso", message: "No tienes acceso a esta web." } };
  }
  if (error instanceof ColaboradoresPermissionError) {
    return {
      nivel: "warn",
      error: { code: "sin_permiso", message: "Solo el propietario y los administradores del espacio pueden gestionar los colaboradores." },
    };
  }
  if (error instanceof InvitacionInvalidaError) {
    return {
      nivel: "warn",
      error: { code: "invitacion_no_valida", message: "El enlace de invitación no es válido, ya se ha usado o ha caducado. Pide una invitación nueva." },
    };
  }
  if (error instanceof CredencialesInvalidasError) {
    // Mensaje neutro a propósito: no revela si el correo ya tiene cuenta.
    return {
      nivel: "warn",
      error: {
        code: "credenciales_invalidas",
        message: "Revisa el correo o la contraseña e inténtalo de nuevo. Si no la recuerdas, pide al administrador que restablezca el acceso.",
      },
    };
  }
  if (error instanceof ContrasenaInvalidaError) {
    return { nivel: "warn", error: { code: "validacion", message: error.message, fields: { password: [error.message] } } };
  }
  if (error instanceof CorreoNoEnviadoError) {
    return {
      nivel: "warn",
      error: {
        code: "correo_no_enviado",
        message: "No se ha podido enviar el correo de invitación. La invitación queda anulada: vuelve a intentarlo en unos minutos.",
      },
    };
  }
  if (error instanceof ConsultaDesconocidaError) {
    return { nivel: "warn", error: { code: "validacion", message: error.message, fields: { consultas: [error.message] } } };
  }
  if (error instanceof EnriquecimientoSinGuardarError) {
    return { nivel: "error", error: { code: "guardado_pendiente", message: error.message } };
  }
  if (error instanceof InspeccionesPendientesError) {
    return { nivel: "warn", error: { code: "validacion", message: error.message } };
  }
  if (error instanceof LimitePeticionesError) {
    return { nivel: "warn", error: { code: "demasiadas_peticiones", message: error.message } };
  }
  if (error instanceof ColaboradorYaActivoError) {
    return {
      nivel: "warn",
      error: { code: "validacion", message: "Esa persona ya es colaboradora de esta web.", fields: { email: ["Ya tiene acceso a esta web. Revoca su acceso si quieres reinvitarla con otros permisos."] } },
    };
  }
  if (error instanceof InvitacionNoEncontradaError) {
    return { nivel: "warn", error: { code: "no_encontrada", message: "Esa invitación ya se ha usado, caducado o fue anulada. Recarga la lista para ver el estado actual." } };
  }
  if (error instanceof WebPermissionError) {
    return {
      nivel: "warn",
      error: { code: "sin_permiso", message: "Solo el propietario y los administradores del espacio pueden editar una web." },
    };
  }
  if (error instanceof ConexionPermissionError) {
    return {
      nivel: "warn",
      error: { code: "sin_permiso", message: "Solo el propietario y los administradores del espacio pueden gestionar las conexiones." },
    };
  }
  if (error instanceof AnaliticasPermissionError) {
    return { nivel: "warn", error: { code: "sin_permiso", message: "Solo el propietario y los administradores del espacio pueden cambiar objetivos, reglas y anotaciones." } };
  }
  if (error instanceof ResumenesIaPermissionError) {
    return { nivel: "warn", error: { code: "sin_permiso", message: "Solo el propietario y los administradores del espacio pueden activar o desactivar los resúmenes por IA." } };
  }
  if (error instanceof MarcaPermissionError) {
    return { nivel: "warn", error: { code: "sin_permiso", message: "Solo el propietario y los administradores del espacio pueden cambiar la marca de los informes." } };
  }
  if (error instanceof ModuloApagadoError) {
    return { nivel: "warn", error: { code: "validacion", message: "El módulo de analíticas está apagado en esta web. Actívalo para guardar cambios." } };
  }
  if (error instanceof SeoPermissionError) {
    return { nivel: "warn", error: { code: "sin_permiso", message: "Solo el propietario y los administradores del espacio pueden cambiar el SEO." } };
  }
  if (error instanceof DuplicateReservationError) {
    return { nivel: "warn", error: { code: "validacion", message: "Esa palabra semilla ya se investigó hoy o hay una investigación en curso con ella. Espera a que termine, o prueba mañana o con otra semilla." } };
  }
  if (error instanceof InvestigacionFilaNoEncontradaError) {
    return { nivel: "warn", error: { code: "no_encontrada", message: "Esa palabra ya no está en el histórico de investigaciones. Recarga la lista para ver el estado actual." } };
  }
  if (error instanceof PreguntaIaNoEncontradaError) {
    return { nivel: "warn", error: { code: "no_encontrada", message: "Esa pregunta ya no existe en esta web. Recarga la lista para ver el estado actual." } };
  }
  if (error instanceof CompetidorNoEncontradoError) {
    return { nivel: "warn", error: { code: "no_encontrada", message: "Ese competidor ya no existe en esta web. Recarga la lista para ver el estado actual." } };
  }
  if (error instanceof CompetidorPropioError) {
    return { nivel: "warn", error: { code: "validacion", message: error.message, fields: { domain: [error.message] } } };
  }
  if (error instanceof PlanNoEncontradoError) {
    return { nivel: "warn", error: { code: "no_encontrada", message: "Ese plan ya no existe o es de otra web." } };
  }
  if (error instanceof ExclusionNoEncontradaError) {
    return { nivel: "warn", error: { code: "no_encontrada", message: error.message } };
  }
  if (error instanceof ExclusionesLimiteError) {
    return { nivel: "warn", error: { code: "validacion", message: error.message, fields: { patron: [error.message] } } };
  }
  if (error instanceof WatchedUrlLimitError) {
    return { nivel: "warn", error: { code: "validacion", message: error.message, fields: { url: [error.message] } } };
  }
  if (error instanceof RangosActivacionRechazadaError) {
    return { nivel: "warn", error: { code: "validacion", message: error.message } };
  }
  if (error instanceof ConsumoSuperaTopeError) {
    return { nivel: "warn", error: { code: "validacion", message: error.message } };
  }
  if (error instanceof SeoModuloApagadoError) {
    return { nivel: "warn", error: { code: "validacion", message: "El módulo SEO está apagado en esta web. Actívalo para guardar cambios." } };
  }
  if (error instanceof CampanasPermissionError) {
    return { nivel: "warn", error: { code: "sin_permiso", message: "Solo el propietario y los administradores del espacio pueden cambiar las alertas de campañas." } };
  }
  if (error instanceof CampanasModuloApagadoError) {
    return { nivel: "warn", error: { code: "validacion", message: "El módulo de campañas está apagado en esta web. Actívalo para guardar cambios." } };
  }
  if (error instanceof CampaignRuleError) {
    return { nivel: "warn", error: { code: "validacion", message: error.message, fields: { campaignId: [error.message] } } };
  }
  if (error instanceof FeatureDisabledError) {
    return { nivel: "warn", error: { code: "validacion", message: `${SEO_FEATURE_LABELS[error.feature]} está apagada para esta web. Enciéndela en Configuración, pestaña Consumo, para usarla.` } };
  }
  if (error instanceof GeoPreguntaInvalidaError) {
    return { nivel: "warn", error: { code: "validacion", message: error.message, fields: { question: [error.message] } } };
  }
  if (error instanceof SeoKeywordLimitError || error instanceof CompetidoresLimiteError || error instanceof GeoPreguntasLimiteError || error instanceof GeoModelosLimiteError || error instanceof SeoKeywordInvalidError || error instanceof SeoAuditInProgressError || error instanceof BudgetExceededError) {
    return { nivel: "warn", error: { code: "validacion", message: error instanceof BudgetExceededError ? "Este mes ya no queda presupuesto de Datos SEO avanzados para esa operación. Sube el presupuesto en Integraciones o espera al mes que viene." : error.message } };
  }
  if (error instanceof DataforseoRejectedError) {
    return { nivel: "warn", error: { code: "validacion", message: "Datos SEO avanzados ha rechazado el acceso. Comprueba el correo y la contraseña de la API (no es la contraseña de la web) y vuelve a probar.", fields: { password: ["Datos SEO avanzados ha rechazado estas credenciales."] } } };
  }
  if (error instanceof AlertItemNotFoundError) {
    return { nivel: "warn", error: { code: "no_encontrada", message: "Ese elemento ya no existe en este espacio. Recarga la lista para ver el estado actual." } };
  }
  if (error instanceof ArchivedGoalRuleError) {
    return { nivel: "warn", error: { code: "validacion", message: error.message } };
  }
  if (error instanceof BuiltinRuleError) {
    return { nivel: "warn", error: { code: "validacion", message: "Una regla incorporada solo se puede pausar o reactivar." } };
  }
  if (error instanceof GoogleResourceError || error instanceof CloudflareError || error instanceof ClarityError) {
    return { nivel: "warn", error: { code: "validacion", message: error.message } };
  }
  if (error instanceof CrmdevKeyRequiredError) {
    return { nivel: "warn", error: { code: "validacion", message: "Revisa los campos marcados y vuelve a intentarlo.", fields: { key: ["Pega de nuevo la clave de CRMDev: al cambiar la dirección hay que volver a introducirla."] } } };
  }
  if (error instanceof CrmdevSelectionError) {
    return { nivel: "warn", error: { code: "validacion", message: "Revisa los campos marcados y vuelve a intentarlo.", fields: { projectId: ["Ese proyecto ya no existe en CRMDev. Recarga la lista y elige otro."] } } };
  }
  if (error instanceof GooglePublicKeyInvalidError) {
    return { nivel: "warn", error: { code: "validacion", message: "Revisa los campos marcados y vuelve a intentarlo.", fields: { apiKey: [error.message] } } };
  }
  if (error instanceof GooglePublicKeyTransientError) {
    return { nivel: "warn", error: { code: "validacion", message: error.message } };
  }
  if (error instanceof CrmdevError) {
    if (error.code === "clave_invalida") {
      return { nivel: "warn", error: { code: "validacion", message: "CRMDev ha rechazado la clave.", fields: { key: ["CRMDev ha rechazado la clave. Comprueba que es una clave de API vigente y vuelve a pegarla."] } } };
    }
    return { nivel: "warn", error: { code: "crmdev_no_disponible", message: "CRMDev no responde o ha devuelto algo inesperado. Inténtalo de nuevo en unos minutos." } };
  }
  if (error instanceof ConnectorInactiveError) {
    return { nivel: "warn", error: { code: "crmdev_no_disponible", message: "CRMDev no está conectado o está apagado en este espacio. Configúralo en las conexiones." } };
  }
  if (error instanceof ModuleDisabledError) {
    return { nivel: "warn", error: { code: "validacion", message: "El módulo de analíticas está apagado en este espacio o en esta web. Actívalo para listar o enlazar recursos." } };
  }
  if (error instanceof AuthExpiredError) {
    return { nivel: "warn", error: { code: "validacion", message: "Google ha rechazado el acceso. Comprueba que la cuenta tiene permiso sobre el recurso y que las APIs están activadas, o vuelve a conectar la cuenta." } };
  }
  if (error instanceof NotFoundError) {
    return { nivel: "warn", error: { code: "no_encontrada", message: "Ese recurso de Google ya no existe o la cuenta no tiene acceso. Recarga la lista." } };
  }
  if (error instanceof QuotaExceededError || error instanceof TransientError) {
    return { nivel: "warn", error: { code: "interno", message: "Google no ha respondido bien. Inténtalo de nuevo en unos minutos." } };
  }
  if (error instanceof ConnectionNotFoundError) {
    return { nivel: "warn", error: { code: "no_encontrada", message: "Esa conexión ya no existe en este espacio. Recarga la lista para ver el estado actual." } };
  }
  if (error instanceof ReportNotFoundError) {
    return { nivel: "warn", error: { code: "no_encontrada", message: "Ese informe ya no existe en este espacio. Recarga la lista para ver el estado actual." } };
  }
  if (error instanceof ProviderAccountNotFoundError) {
    return { nivel: "warn", error: { code: "no_encontrada", message: "Esa cuenta ya no existe en este espacio. Recarga la lista para ver el estado actual." } };
  }
  if (error instanceof ApiKeyNotFoundError || error instanceof SiteNotFoundError) {
    return {
      nivel: "warn",
      error: { code: "no_encontrada", message: "Ese elemento ya no existe o ya estaba revocado. Recarga la lista para ver el estado actual." },
    };
  }
  if (error instanceof SnapshotChangedError) {
    return {
      nivel: "warn",
      error: {
        code: "cambio_estado_cambiado",
        message: "La plataforma ha cambiado desde que se previsualizó: el cambio se cerró sin aplicarse. Vuelve a previsualizarlo para ver el estado actual.",
      },
    };
  }
  if (error instanceof AccountChangedError) {
    return {
      nivel: "warn",
      error: {
        code: "cambio_cuenta_cambiada",
        message: "La cuenta de la plataforma ya no es la de la previsualización: el cambio se cerró sin aplicarse. Vuelve a previsualizarlo.",
      },
    };
  }
  if (error instanceof PendingActionNotFoundError) {
    return {
      nivel: "warn",
      error: {
        code: "cambio_cerrado",
        message: "Ese cambio ya se aplicó, caducó o fue cerrado. Recarga la lista para ver los cambios pendientes actuales.",
      },
    };
  }
  if (error instanceof TooManyPreviewsError) {
    return {
      nivel: "warn",
      error: {
        code: "cambio_limite",
        message: `Como máximo ${error.limite} previsualizaciones por minuto en este espacio. Espera un momento y vuelve a intentarlo.`,
      },
    };
  }
  if (error instanceof WriteDefinitivelyFailedError) {
    return {
      nivel: "warn",
      error: {
        code: "cambio_rechazado",
        message: `La plataforma rechazó el cambio (${error.code}) y no se aplicó nada. Revisa la conexión y la cuenta en Integraciones.`,
      },
    };
  }
  return {
    nivel: "error",
    error: { code: "interno", message: "No hemos podido completar la operación. Inténtalo de nuevo en unos segundos." },
  };
}
