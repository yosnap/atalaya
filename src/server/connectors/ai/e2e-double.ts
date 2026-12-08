import type { AiProviderName, ChunkRespuesta, SummaryCompletion, SummaryProvider, SummaryRequest } from "./provider";

/**
 * Doble del proveedor de IA para las pruebas de extremo a extremo. Se activa con `ATALAYA_E2E_AI_DOBLE=1` y
 * únicamente contra la base `_test` (la puerta está en la factoría, igual que el doble de CRMDev): así el chat en
 * vivo, la cancelación y los límites se pueden probar sin credenciales reales ni gasto.
 *
 * El texto trae Markdown y algo de HTML hostil a propósito: la respuesta en vivo se comprueba también como
 * canario de XSS (el HTML debe verse como texto, nunca ejecutarse).
 */

const RETRASO_MS = Number(process.env.ATALAYA_E2E_AI_DOBLE_RETRASO_MS ?? "25");
const TEXTO =
  process.env.ATALAYA_E2E_AI_DOBLE_TEXTO ??
  "## Respuesta de prueba\n\n- Primero\n- **Segundo**\n\n`código` y enlace [texto](https://example.com).\n\n<script>alert(1)</script>\n<img src=x onerror=alert(1)>\n\nFin de la prueba.";

const pausa = (ms: number) => new Promise<void>((resolver) => setTimeout(resolver, ms));

function trocear(texto: string): string[] {
  const trozos: string[] = [];
  for (let i = 0; i < texto.length; i += 9) trozos.push(texto.slice(i, i + 9));
  return trozos;
}

export function createE2eAiDouble(): SummaryProvider {
  const completion: SummaryCompletion = { text: TEXTO, inputTokens: 10, outputTokens: 20 };
  return {
    name: "claude-agent-sdk" as AiProviderName,
    model: "doble-e2e",
    async generate(_peticion: SummaryRequest): Promise<SummaryCompletion> {
      await pausa(RETRASO_MS);
      return completion;
    },
    async *generateStream(_peticion: SummaryRequest): AsyncIterable<ChunkRespuesta> {
      for (const trozo of trocear(TEXTO)) {
        await pausa(RETRASO_MS);
        yield { tipo: "delta", texto: trozo };
      }
      yield { tipo: "fin", completion };
    },
  };
}