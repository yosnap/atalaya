import type { Env } from "../../env";
import { createClaudeAgentSdkProvider, type AgentSdkQuery } from "./claude-agent-sdk";
import { createE2eAiDouble } from "./e2e-double";
import { createAnthropicProvider, createOpenAiProvider, type AiFetch } from "./http-providers";
import type { SummaryProvider } from "./provider";

export interface SummaryProviderDeps {
  /** Salida de red de los proveedores por API; la usan solo `anthropic` y `openai`. */
  fetch: AiFetch;
  query?: AgentSdkQuery;
}

type EntornoIa = Pick<Env, "AI_PROVIDER" | "AI_MODEL" | "CLAUDE_CODE_OAUTH_TOKEN" | "ANTHROPIC_API_KEY" | "OPENAI_API_KEY" | "OPENAI_BASE_URL">;

/** Proveedor elegido por configuración. Sin sus credenciales devuelve `undefined`: el resumen queda apagado. */
export function createSummaryProvider(env: EntornoIa, deps: SummaryProviderDeps): SummaryProvider | undefined {
  // Doble para e2e: solo con la variable explícita y contra la base `_test`, como el doble de CRMDev.
  if (process.env.ATALAYA_E2E_AI_DOBLE === "1" && (process.env.DATABASE_URL ?? "").endsWith("_test")) {
    return createE2eAiDouble();
  }
  const model = env.AI_MODEL;
  if (env.AI_PROVIDER === "claude-agent-sdk") {
    return env.CLAUDE_CODE_OAUTH_TOKEN ? createClaudeAgentSdkProvider({ model, oauthToken: env.CLAUDE_CODE_OAUTH_TOKEN, query: deps.query }) : undefined;
  }
  if (env.AI_PROVIDER === "anthropic") return env.ANTHROPIC_API_KEY ? createAnthropicProvider({ model, apiKey: env.ANTHROPIC_API_KEY, fetch: deps.fetch }) : undefined;
  return env.OPENAI_API_KEY && env.OPENAI_BASE_URL ? createOpenAiProvider({ model, apiKey: env.OPENAI_API_KEY, baseUrl: env.OPENAI_BASE_URL, fetch: deps.fetch }) : undefined;
}
