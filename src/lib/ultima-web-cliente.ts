/**
 * Última web registrada en esta pestaña: evita una llamada al servidor en cada cambio de sección.
 * Solo se usa en el cliente (en servidor el estado de módulo sería de todos los usuarios) y se limpia al cerrar sesión.
 */
let registrada: string | undefined;

export const ultimaWebRegistrada = (): string | undefined => registrada;
export const registrarUltimaWebEnCliente = (webId: string): void => {
  registrada = webId;
};
export const olvidarUltimaWebEnCliente = (): void => {
  registrada = undefined;
};
