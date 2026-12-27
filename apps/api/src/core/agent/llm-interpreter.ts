/**
 * Interpretador baseado em LLM (Gemini na demonstração, ADRs 0007 e 0015).
 * Gera as declarações diretamente do registry (sem duplicar schemas), deixa confirmações e desfazer
 * fora do alcance do modelo e valida o retorno antes de entregar a chamada ao backend.
 */
import { z } from 'zod'
import type { LlmClient, ToolDeclaration } from '../llm/gemini.js'
import { buildSystemPrompt } from '../llm/prompt.js'
import type { Interpreter } from './interpreter.js'
import type { ToolRegistry } from './registry.js'

/** Ferramentas determinísticas que o modelo nunca pode escolher. */
export const LLM_EXCLUDED_TOOLS: ReadonlySet<string> = new Set([
  'confirm_pending',
  'cancel_pending',
  'undo_last',
])

/** Gera as declarações JSON Schema (de entrada) para o LLM a partir do registry. */
export function toolDeclarations(
  registry: ToolRegistry,
  excluded: ReadonlySet<string> = LLM_EXCLUDED_TOOLS,
): ToolDeclaration[] {
  const declarations: ToolDeclaration[] = []
  for (const tool of registry.values()) {
    if (excluded.has(tool.name)) continue
    // `io: 'input'` garante que campos com `.default()` não virem obrigatórios para o modelo.
    const parametersJsonSchema = {
      ...(z.toJSONSchema(tool.input, { io: 'input' }) as Record<string, unknown>),
    }
    delete parametersJsonSchema['$schema']
    declarations.push({
      name: tool.name,
      description: tool.description,
      parametersJsonSchema,
    })
  }
  return declarations
}

export function createLlmInterpreter(
  client: LlmClient,
  registry: ToolRegistry,
  excluded: ReadonlySet<string> = LLM_EXCLUDED_TOOLS,
): Interpreter {
  const declarations = toolDeclarations(registry, excluded)
  // Compara a resposta apenas contra o que foi declarado, nunca contra o registry inteiro.
  const allowed = new Map(declarations.map((d) => [d.name, registry.get(d.name)!]))

  return async (text, context) => {
    let call
    try {
      call = await client.chooseTool({
        text,
        systemPrompt: buildSystemPrompt(context),
        declarations,
      })
    } catch {
      return { kind: 'not_understood', fields: {} }
    }
    if (!call) return { kind: 'not_understood', fields: {} }

    const tool = allowed.get(call.name)
    if (!tool) return { kind: 'not_understood', fields: {} }

    const parsed = tool.input.safeParse(call.args)
    if (!parsed.success) return { kind: 'not_understood', fields: {} }

    return { kind: 'call', tool: tool.name, args: parsed.data }
  }
}
