/**
 * Módulos del producto. Viven aquí, no en el esquema, para que el cliente pueda importarlos sin arrastrar la base de
 * datos al paquete del navegador.
 */
export const MODULES = ["seo", "analiticas", "campanas"] as const;
export type ModuleName = (typeof MODULES)[number];
