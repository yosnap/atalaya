import { z } from "zod";

const ID = /^\d{1,20}$/;
/** Contenedor de GTM tal como se guarda en `connection.resource_id`. */
export const CONTAINER_PATH = /^accounts\/\d{1,20}\/containers\/\d{1,20}$/;

const BASE = "https://tagmanager.googleapis.com/tagmanager/v2";

export const gtmUrls = {
  liveVersion: (contenedor: string) => `${BASE}/${contenedor}/versions:live`,
  latestHeader: (contenedor: string) => `${BASE}/${contenedor}/version_headers:latest`,
  workspaces: (contenedor: string, pagina?: string) => `${BASE}/${contenedor}/workspaces${pagina ? `?pageToken=${encodeURIComponent(pagina)}` : ""}`,
  workspaceStatus: (contenedor: string, workspaceId: string) => `${BASE}/${contenedor}/workspaces/${workspaceId}/status`,
};

const id = z.string().regex(ID);

const tag = z.object({
  tagId: id,
  name: z.string().default(""),
  type: z.string().default(""),
  paused: z.boolean().default(false),
  firingTriggerId: z.array(z.string()).default([]),
  blockingTriggerId: z.array(z.string()).default([]),
  // Comprobaciones de consentimiento por etiqueta: es como se configura el modo de consentimiento la mayoría
  // de las veces (sin un activador de inicialización propio).
  consentSettings: z.object({ consentStatus: z.string().default("notSet") }).optional(),
  setupTag: z.array(z.object({ tagName: z.string().optional() })).default([]),
  teardownTag: z.array(z.object({ tagName: z.string().optional() })).default([]),
});
const trigger = z.object({ triggerId: id, name: z.string().default(""), type: z.string().default("") });

/** Versión en vivo (`versions:live`): solo lo que usan las reglas. */
export const liveVersionSchema = z.object({
  containerVersionId: id,
  tag: z.array(tag).default([]),
  trigger: z.array(trigger).default([]),
});
export type GtmLiveVersion = z.infer<typeof liveVersionSchema>;
export type GtmTag = z.infer<typeof tag>;
export type GtmTrigger = z.infer<typeof trigger>;

export const latestHeaderSchema = z.object({ containerVersionId: id });

export const workspacesSchema = z.object({
  workspace: z.array(z.object({ workspaceId: id, name: z.string().default("") })).default([]),
  nextPageToken: z.string().max(2000).optional(),
});

/** Estado de un espacio de trabajo: solo se cuentan las entidades cambiadas, no se guardan. */
export const workspaceStatusSchema = z.object({ workspaceChange: z.array(z.unknown()).default([]) });
