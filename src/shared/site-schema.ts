import { z } from "zod";
import { domainSchema } from "./domain";

/** Fuentes que pueden identificar una web en otros sistemas. */
export const EXTERNAL_SOURCES = ["central", "crmdev", "agoraone"] as const;
export const MAX_EXTERNAL_REFS = 20;

const textoAcotado = z.string().trim().min(1, "No puede estar vacío").max(128, "Máximo 128 caracteres");

export const externalRefSchema = z.strictObject({
  source: z.enum(EXTERNAL_SOURCES, { error: `La fuente debe ser una de: ${EXTERNAL_SOURCES.join(", ")}` }),
  id: textoAcotado,
  org: textoAcotado.optional(),
  /** Último nombre conocido del proyecto (CRMDev) y del cliente, con la fecha en la que se leyó. */
  name: textoAcotado.optional(),
  orgName: textoAcotado.optional(),
  /** Logo (URL https) leído al vincular: el del proyecto, o el del cliente si el proyecto no tiene. */
  logo: z.string().trim().min(1).max(512).optional(),
  nameAt: z.iso.datetime().optional(),
});

export type ExternalRef = z.infer<typeof externalRefSchema>;

export const externalRefsSchema = z
  .array(externalRefSchema)
  .max(MAX_EXTERNAL_REFS, `Máximo ${MAX_EXTERNAL_REFS} referencias por web`)
  .superRefine((refs, ctx) => {
    const vistas = new Set<string>();
    refs.forEach((ref, indice) => {
      const clave = `${ref.source}\u0000${ref.id}`;
      if (vistas.has(clave)) {
        ctx.addIssue({
          code: "custom",
          path: [indice],
          message: "La referencia (fuente, id) está repetida en la misma web",
        });
      }
      vistas.add(clave);
    });
  });

/** Datos para crear una web; el mismo esquema sirve a la interfaz, la API y el MCP. */
export const siteInputSchema = z.strictObject({
  name: z.string().trim().min(1, "El nombre no puede estar vacío").max(120, "Máximo 120 caracteres"),
  domain: domainSchema,
  externalRefs: externalRefsSchema.default([]),
});

export type SiteInput = z.output<typeof siteInputSchema>;
