import { z } from "zod";
import { AI_REQUEST_TIMEOUT_MS, SummaryProviderError, type SummaryProvider, type SummaryRequest } from "./provider";

/** Salida de red inyectable: en producción es la que pasa por la comprobación de destinos; en pruebas, un doble. */
export type AiFetch = (url: string, init: { method: "POST"; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{ status: number; text(): Promise<string> }>;

const usoAnthropic = z.object({ input_tokens: z.number().optional(), output_tokens: z.number().optional() }).optional();
const respuestaAnthropic = z.object({ content: z.array(z.object({ type: z.string(), text: z.string().optional() })), usage: usoAnthropic });
const respuestaOpenai = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
  usage: z.object({ prompt_tokens: z.number().optional(), completion_tokens: z.number().optional() }).optional(),
});

async function enviar(fetchFn: AiFetch, url: string, cabeceras: Record<string, string>, cuerpo: unknown, peticion: SummaryRequest): Promise<unknown> {
  const control = new AbortController();
  const plazo = setTimeout(() => control.abort(), peticion.timeoutMs ?? AI_REQUEST_TIMEOUT_MS);
  peticion.signal?.addEventListener("abort", () => control.abort(), { once: true });
  try {
    const r = await fetchFn(url, { method: "POST", headers: { "content-type": "application/json", ...cabeceras }, body: JSON.stringify(cuerpo), signal: control.signal });
    if (r.status === 429) throw new SummaryProviderError("limite");
    if (r.status >= 500) throw new SummaryProviderError("no_disponible");
    if (r.status < 200 || r.status >= 300) throw new SummaryProviderError("rechazado");
    try {
      return JSON.parse(await r.text());
    } catch {
      throw new SummaryProviderError("respuesta_no_valida");
    }
  } catch (error) {
    if (error instanceof SummaryProviderError) throw error;
    throw new SummaryProviderError(control.signal.aborted ? "tiempo_agotado" : "no_disponible");
  } finally {
    clearTimeout(plazo);
  }
}

/** Turnos que se envían: el historial y, al final, el turno actual. El informe no trae historial y envía uno solo. */
const turnos = (p: SummaryRequest) => [...(p.messages ?? []).map((m) => ({ role: m.role, content: m.content })), { role: "user" as const, content: p.user }];

/** API de mensajes de Anthropic con clave de API. */
export function createAnthropicProvider(o: { model: string; apiKey: string; fetch: AiFetch; baseUrl?: string }): SummaryProvider {
  return {
    name: "anthropic",
    model: o.model,
    async generate(p) {
      const bruto = await enviar(o.fetch, `${o.baseUrl ?? "https://api.anthropic.com"}/v1/messages`, { "x-api-key": o.apiKey, "anthropic-version": "2023-06-01" }, { model: o.model, max_tokens: p.maxTokens, system: p.system, messages: turnos(p) }, p);
      const r = respuestaAnthropic.safeParse(bruto);
      const texto = r.success ? r.data.content.filter((c) => c.type === "text").map((c) => c.text ?? "").join("") : "";
      if (!r.success || texto === "") throw new SummaryProviderError("respuesta_no_valida");
      return { text: texto, inputTokens: r.data.usage?.input_tokens ?? null, outputTokens: r.data.usage?.output_tokens ?? null };
    },
  };
}

/** API compatible con OpenAI (chat completions) con URL base configurable. */
export function createOpenAiProvider(o: { model: string; apiKey: string; baseUrl: string; fetch: AiFetch }): SummaryProvider {
  return {
    name: "openai",
    model: o.model,
    async generate(p) {
      const bruto = await enviar(o.fetch, `${o.baseUrl.replace(/\/+$/, "")}/chat/completions`, { authorization: `Bearer ${o.apiKey}` }, { model: o.model, max_tokens: p.maxTokens, messages: [{ role: "system", content: p.system }, ...turnos(p)] }, p);
      const r = respuestaOpenai.safeParse(bruto);
      const texto = r.success ? (r.data.choices[0]?.message.content ?? "") : "";
      if (!r.success || texto === "") throw new SummaryProviderError("respuesta_no_valida");
      return { text: texto, inputTokens: r.data.usage?.prompt_tokens ?? null, outputTokens: r.data.usage?.completion_tokens ?? null };
    },
  };
}
