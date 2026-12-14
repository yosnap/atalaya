import { z } from "zod";

/** Todo lo que llega del proveedor es dato: los esquemas son laxos y un campo con otro tipo se descarta en vez de tirar la fila. */
const num = z.number().finite().nullish().catch(undefined);
const txt = z.string().nullish().catch(undefined);
const bool = z.boolean().nullish().catch(undefined);

const paginaRastreoSchema = z.looseObject({
  url: z.string().min(1),
  status_code: num,
  resource_type: txt,
  location: txt,
  /** Cabecera X-Robots-Tag, si el rastreo la entrega (campo sin verificar contra datos reales). */
  x_robots_tag: txt,
  size: num,
  click_depth: num,
  page_timing: z.looseObject({ duration_time: num }).nullish().catch(undefined),
  checks: z.record(z.string(), z.unknown()).nullish().catch(undefined),
  meta: z
    .looseObject({
      title: txt,
      description: txt,
      canonical: txt,
      /** Contenido de la etiqueta meta robots, si el rastreo lo entrega (campo sin verificar contra datos reales). */
      robots: txt,
      title_length: num,
      description_length: num,
      internal_links_count: num,
      external_links_count: num,
      inbound_links_count: num,
      htags: z.record(z.string(), z.array(z.string())).nullish().catch(undefined),
      content: z.looseObject({ plain_text_word_count: num }).nullish().catch(undefined),
      social_media_tags: z.record(z.string(), z.unknown()).nullish().catch(undefined),
    })
    .nullish()
    .catch(undefined),
});
export type PaginaRastreo = z.infer<typeof paginaRastreoSchema>;
export const parsePaginaRastreo = (valor: unknown): PaginaRastreo | undefined => {
  const r = paginaRastreoSchema.safeParse(valor);
  return r.success ? r.data : undefined;
};

const enlaceSchema = z.looseObject({
  type: txt,
  link_from: txt,
  link_to: txt,
  page_from: txt,
  page_to: txt,
  domain_from: txt,
  domain_to: txt,
  dofollow: bool,
  is_broken: bool,
  link_attribute: z.array(z.string()).nullish().catch(undefined),
  text: txt,
  image_alt: txt,
  page_to_status_code: num,
});
export type EnlaceRastreo = z.infer<typeof enlaceSchema>;
export const parseEnlaceRastreo = (valor: unknown): EnlaceRastreo | undefined => {
  const r = enlaceSchema.safeParse(valor);
  return r.success ? r.data : undefined;
};

const recursoSchema = z.looseObject({
  resource_type: txt,
  url: z.string().min(1),
  status_code: num,
  size: num,
  meta: z.looseObject({ alternative_text: txt, original_width: num, original_height: num }).nullish().catch(undefined),
});
export type RecursoRastreo = z.infer<typeof recursoSchema>;
export const parseRecursoRastreo = (valor: unknown): RecursoRastreo | undefined => {
  const r = recursoSchema.safeParse(valor);
  return r.success ? r.data : undefined;
};
