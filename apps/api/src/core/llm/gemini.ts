import { GoogleGenAI, type FunctionCall, type GenerateContentParameters } from '@google/genai'

/** Limite de saída suficiente para uma chamada de ferramenta em JSON. */
export const GEMINI_MAX_OUTPUT_TOKENS = 256
/** Tempo máximo de espera antes de abortar a chamada e devolver "não entendi". */
export const GEMINI_TIMEOUT_MS = 10_000

export type ToolDeclaration = {
  name: string
  description: string
  parametersJsonSchema: unknown
}

export type LlmCall = {
  name: string
  args: Record<string, unknown>
}

export type LlmRequest = {
  text: string
  systemPrompt: string
  declarations: ToolDeclaration[]
}

export type LlmClient = {
  chooseTool: (request: LlmRequest) => Promise<LlmCall | null>
}

/** Subconjunto mínimo do `@google/genai` usado aqui, para permitir injeção nos testes. */
export type GenAiSdk = {
  models: {
    generateContent: (
      params: GenerateContentParameters,
    ) => Promise<{ functionCalls?: FunctionCall[] | undefined }>
  }
}

export type GeminiClientOptions = {
  apiKey?: string
  model?: string
  sdk?: GenAiSdk
  timeoutMs?: number
  maxOutputTokens?: number
  /** Recebe apenas a categoria do erro, nunca o texto do usuário ou a chave da API. */
  onError?: (errorType: string) => void
}

function errorTypeOf(error: unknown, aborted: boolean): string {
  if (aborted) return 'timeout'
  if (typeof error === 'object' && error !== null && 'status' in error && error.status === 429) {
    return 'rate_limit'
  }
  if (error instanceof Error && error.name) return error.name
  return 'unknown'
}

/**
 * Cliente fino sobre o `@google/genai`: envia o texto com as declarações de ferramentas e devolve
 * a chamada escolhida ou `null`. Qualquer erro, timeout, 429 ou ausência de modelo vira `null`.
 */
export function createGeminiClient(options: GeminiClientOptions): LlmClient {
  const model = options.model?.trim() ?? ''
  const apiKey = options.apiKey?.trim() ?? ''
  const timeoutMs = options.timeoutMs ?? GEMINI_TIMEOUT_MS
  const maxOutputTokens = options.maxOutputTokens ?? GEMINI_MAX_OUTPUT_TOKENS
  const sdk: GenAiSdk | null = options.sdk ?? (apiKey ? new GoogleGenAI({ apiKey }) : null)

  return {
    async chooseTool({ text, systemPrompt, declarations }) {
      if (!model || !sdk || declarations.length === 0) return null

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        const response = await sdk.models.generateContent({
          model,
          contents: text,
          config: {
            systemInstruction: systemPrompt,
            tools: [{ functionDeclarations: declarations }],
            maxOutputTokens,
            temperature: 0,
            abortSignal: controller.signal,
          },
        })
        const first = response.functionCalls?.[0]
        if (!first?.name) return null
        return { name: first.name, args: first.args ?? {} }
      } catch (error) {
        options.onError?.(errorTypeOf(error, controller.signal.aborted))
        return null
      } finally {
        clearTimeout(timer)
      }
    },
  }
}
