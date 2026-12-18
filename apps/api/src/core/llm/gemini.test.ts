import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createGeminiClient,
  GEMINI_MAX_OUTPUT_TOKENS,
  GEMINI_TIMEOUT_MS,
  type GenAiSdk,
  type ToolDeclaration,
} from './gemini.js'

const declarations: ToolDeclaration[] = [
  {
    name: 'simulate_purchase',
    description: 'Simula uma compra no cartão',
    parametersJsonSchema: {
      type: 'object',
      properties: { amountCents: { type: 'integer' } },
      required: ['amountCents'],
    },
  },
]

const sampleRequest = {
  text: 'Se eu comprar um celular de 1.800 em 10x no Nubank?',
  systemPrompt: 'Você é o Jarvis.',
  declarations,
}

describe('createGeminiClient', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('envia systemInstruction, declarations, maxOutputTokens e abortSignal e devolve a chamada', async () => {
    const generateContent = vi.fn<GenAiSdk['models']['generateContent']>().mockResolvedValue({
      functionCalls: [
        { name: 'simulate_purchase', args: { card: 'Nubank', amountCents: 180_000 } },
      ],
    })
    const sdk: GenAiSdk = { models: { generateContent } }
    const client = createGeminiClient({ model: 'gemini-test-model', sdk })

    const result = await client.chooseTool(sampleRequest)

    expect(result).toEqual({
      name: 'simulate_purchase',
      args: { card: 'Nubank', amountCents: 180_000 },
    })
    expect(generateContent).toHaveBeenCalledTimes(1)
    const [params] = generateContent.mock.calls[0]!
    expect(params).toMatchObject({
      model: 'gemini-test-model',
      contents: sampleRequest.text,
      config: {
        systemInstruction: sampleRequest.systemPrompt,
        maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
        tools: [{ functionDeclarations: declarations }],
      },
    })
    expect(params.config?.abortSignal).toBeInstanceOf(AbortSignal)
    expect(params.config?.abortSignal?.aborted).toBe(false)
  })

  it('normaliza args ausentes para objeto vazio', async () => {
    const sdk: GenAiSdk = {
      models: {
        generateContent: vi.fn().mockResolvedValue({ functionCalls: [{ name: 'undo_last' }] }),
      },
    }
    const client = createGeminiClient({ model: 'gemini-test-model', sdk })

    expect(await client.chooseTool(sampleRequest)).toEqual({ name: 'undo_last', args: {} })
  })

  it('devolve null sem chamar o SDK quando o modelo, a chave ou as declarações faltam', async () => {
    const generateContent = vi.fn()
    const sdk: GenAiSdk = { models: { generateContent } }

    const noModel = createGeminiClient({ model: '   ', sdk })
    expect(await noModel.chooseTool(sampleRequest)).toBeNull()

    const noKey = createGeminiClient({ model: 'gemini-test-model' })
    expect(await noKey.chooseTool(sampleRequest)).toBeNull()

    const noTools = createGeminiClient({ model: 'gemini-test-model', sdk })
    expect(await noTools.chooseTool({ ...sampleRequest, declarations: [] })).toBeNull()

    expect(generateContent).not.toHaveBeenCalled()
  })

  it('devolve null quando a resposta vem vazia ou sem functionCalls', async () => {
    const generateContent = vi
      .fn()
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ functionCalls: [] })
      .mockResolvedValueOnce({ functionCalls: [{ args: { x: 1 } }] })
    const client = createGeminiClient({
      model: 'gemini-test-model',
      sdk: { models: { generateContent } },
    })

    expect(await client.chooseTool(sampleRequest)).toBeNull()
    expect(await client.chooseTool(sampleRequest)).toBeNull()
    expect(await client.chooseTool(sampleRequest)).toBeNull()
  })

  it('transforma erro 429 e erro genérico em null, registrando só o tipo do erro', async () => {
    const onError = vi.fn()
    const rateLimited = Object.assign(new Error('Quota exceeded for user prompt'), { status: 429 })
    const network = new TypeError('fetch failed: ' + sampleRequest.text)
    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(rateLimited)
      .mockRejectedValueOnce(network)
    const client = createGeminiClient({
      model: 'gemini-test-model',
      sdk: { models: { generateContent } },
      onError,
    })

    expect(await client.chooseTool(sampleRequest)).toBeNull()
    expect(await client.chooseTool(sampleRequest)).toBeNull()
    expect(onError).toHaveBeenNthCalledWith(1, 'rate_limit')
    expect(onError).toHaveBeenNthCalledWith(2, 'TypeError')
  })

  it('aborta por timeout via abortSignal e devolve null sem lançar exceção', async () => {
    vi.useFakeTimers()
    const onError = vi.fn()
    const generateContent = vi.fn(
      (params: { config?: { abortSignal?: AbortSignal } }) =>
        new Promise<never>((_, reject) => {
          params.config?.abortSignal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        }),
    )
    const client = createGeminiClient({
      model: 'gemini-test-model',
      sdk: { models: { generateContent } },
      onError,
    })

    const pending = client.chooseTool(sampleRequest)
    await vi.advanceTimersByTimeAsync(GEMINI_TIMEOUT_MS)

    expect(await pending).toBeNull()
    expect(onError).toHaveBeenCalledWith('timeout')
  })
})
